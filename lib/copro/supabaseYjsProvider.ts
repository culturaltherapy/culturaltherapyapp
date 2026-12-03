"use client";
// Syncs a Yjs document between open browsers over Supabase Realtime, so
// several people can edit a co-production note at once. No extra server or
// service: two PRIVATE broadcast channels per note, guarded by Realtime
// Authorization policies (migration 040):
//
//   copro-note:<id>        document changes  (only contributors and up may send)
//   copro-note-aware:<id>  cursors/presence and sync requests (any member)
//
// Saving the merged state to the database is done by the editor component
// (save_copro_note_state), not here.

import * as Y from "yjs";
import {
  Awareness, encodeAwarenessUpdate, applyAwarenessUpdate, removeAwarenessStates,
} from "y-protocols/awareness";

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export type ProviderStatus = "connecting" | "connected" | "offline";

export class SupabaseYjsProvider {
  readonly awareness: Awareness;
  private docChannel: any;
  private awareChannel: any;
  private destroyed = false;

  constructor(
    private supa: any,
    private noteId: string,
    private doc: Y.Doc,
    private canWrite: boolean,
    private onStatus?: (s: ProviderStatus) => void,
  ) {
    this.awareness = new Awareness(doc);
  }

  connect() {
    this.onStatus?.("connecting");
    // Supabase reuses a channel with the same topic; clear any left over from a
    // previous visit to this note so we never add listeners to a running one.
    for (const topic of [`copro-note:${this.noteId}`, `copro-note-aware:${this.noteId}`]) {
      for (const ch of this.supa.getChannels?.() ?? []) {
        if (ch.topic === `realtime:${topic}`) this.supa.removeChannel(ch);
      }
    }
    this.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);

    this.docChannel = this.supa
      .channel(`copro-note:${this.noteId}`, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "update" }, ({ payload }: any) => {
        if (payload?.u) Y.applyUpdate(this.doc, fromBase64(payload.u), this);
      })
      .on("broadcast", { event: "sync-reply" }, ({ payload }: any) => {
        if (payload?.to === this.doc.clientID && payload?.u) Y.applyUpdate(this.doc, fromBase64(payload.u), this);
      })
      .subscribe();

    this.awareChannel = this.supa
      .channel(`copro-note-aware:${this.noteId}`, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "awareness" }, ({ payload }: any) => {
        if (payload?.u) applyAwarenessUpdate(this.awareness, fromBase64(payload.u), this);
      })
      .on("broadcast", { event: "sync-request" }, ({ payload }: any) => {
        // Someone just opened the note: send them what they're missing
        if (this.canWrite && payload?.sv) {
          const diff = Y.encodeStateAsUpdate(this.doc, fromBase64(payload.sv));
          if (diff.length > 2) this.send(this.docChannel, "sync-reply", { to: payload.from, u: toBase64(diff) });
        }
        this.broadcastAwareness([this.doc.clientID]);
      })
      .subscribe((status: string) => {
        if (this.destroyed) return;
        if (status === "SUBSCRIBED") {
          this.onStatus?.("connected");
          this.send(this.awareChannel, "sync-request", {
            from: this.doc.clientID,
            sv: toBase64(Y.encodeStateVector(this.doc)),
          });
          this.broadcastAwareness([this.doc.clientID]);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          this.onStatus?.("offline");
        }
      });
  }

  private send(channel: any, event: string, payload: Record<string, unknown>) {
    if (!channel || this.destroyed) return;
    channel.send({ type: "broadcast", event, payload }).catch(() => undefined);
  }

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    // Only pass on changes made here (not ones we received or loaded)
    if (origin === this || origin === "load" || !this.canWrite) return;
    this.send(this.docChannel, "update", { u: toBase64(update) });
  };

  private onAwarenessUpdate = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin === this) return;
    this.broadcastAwareness([...added, ...updated, ...removed]);
  };

  private broadcastAwareness(clients: number[]) {
    if (clients.length === 0) return;
    this.send(this.awareChannel, "awareness", { u: toBase64(encodeAwarenessUpdate(this.awareness, clients)) });
  }

  destroy() {
    if (this.destroyed) return;
    removeAwarenessStates(this.awareness, [this.doc.clientID], "leaving");
    this.destroyed = true;
    this.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    this.awareness.destroy();
    if (this.docChannel) this.supa.removeChannel(this.docChannel);
    if (this.awareChannel) this.supa.removeChannel(this.awareChannel);
  }
}
