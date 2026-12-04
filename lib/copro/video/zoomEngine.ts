"use client";
// VideoEngine backed by the Zoom Video SDK for Web (@zoom/videosdk).
// Members never see Zoom: we render everything ourselves. WebRTC video and
// audio modes are requested in the token (see the video-token function), so
// no special cross-origin isolation headers are needed.

import type { BreakoutRoom, BreakoutState, JoinOptions, Participant, VideoEngine, VideoEvents } from "./types";

type Listeners = { [K in keyof VideoEvents]?: Set<VideoEvents[K]> };

const VIDEO_360P = 2; // VideoQuality.Video_360P

export async function createZoomEngine(): Promise<VideoEngine> {
  const ZoomVideo: any = (await import("@zoom/videosdk")).default;
  const client: any = ZoomVideo.createClient();
  let stream: any = null;
  let subsession: any = null;
  let joined = false;
  let breakoutState: BreakoutState = "not_started";
  let pendingRooms: BreakoutRoom[] = []; // created but not opened yet (manual assignment)
  const listeners: Listeners = {};
  const offs: (() => void)[] = [];

  function emit<K extends keyof VideoEvents>(event: K, ...args: Parameters<VideoEvents[K]>) {
    listeners[event]?.forEach((cb) => (cb as any)(...args));
  }

  function toParticipant(u: any): Participant {
    const me = client.getCurrentUserInfo?.();
    return {
      id: u.userId,
      name: u.displayName ?? "Member",
      isMe: !!me && u.userId === me.userId,
      isHost: !!(u.isHost || u.isManager),
      videoOn: !!u.bVideoOn,
      muted: u.muted !== false,
      sharing: !!u.sharerOn,
    };
  }

  const participants = (): Participant[] => (joined ? (client.getAllUser?.() ?? []).map(toParticipant) : []);
  const emitParticipants = () => emit("participants", participants());

  function readRooms(): BreakoutRoom[] {
    if (!subsession) return pendingRooms;
    const list: any[] = subsession.getSubsessionList?.() ?? [];
    if (!list.length) return pendingRooms;
    return list.map((r) => ({
      id: r.subsessionId,
      name: roomName(r.subsessionName),
      participants: (r.userList ?? []).map((u: any) => ({ id: u.userId, name: u.displayName ?? "Member" })),
    }));
  }

  function listen(event: string, cb: (p: any) => void) {
    client.on(event, cb);
    offs.push(() => client.off(event, cb));
  }

  // Zoom names new rooms "Subsession 1", "Subsession 2"... Show our own wording.
  const roomName = (n?: string) => (n ?? "").replace(/^Subsession\s*(\d+)$/i, "Room $1") || "Room";

  const STATUS: Record<number, BreakoutState> = { 1: "not_started", 2: "open", 3: "closing", 4: "closed" };
  const HELP: Record<number, "received" | "busy" | "ignored" | "already_here"> = { 0: "received", 1: "busy", 2: "ignored", 3: "already_here" };

  const engine: VideoEngine = {
    name: "zoom",

    async join(opts: JoinOptions) {
      await client.init("en-US", "Global", {
        patchJsMedia: true,
        leaveOnPageUnload: true,
        enforceMultipleVideos: { disableRenderLimits: true },
      });
      await client.join(opts.topic, opts.token, opts.userName);
      joined = true;
      stream = client.getMediaStream();
      subsession = client.getSubsessionClient?.() ?? null;

      listen("user-added", emitParticipants);
      listen("user-removed", emitParticipants);
      listen("user-updated", emitParticipants);
      listen("peer-video-state-change", (p) => { emit("videoChange", p.userId, p.action === "Start"); emitParticipants(); });
      listen("active-speaker", (p) => emit("activeSpeaker", Array.isArray(p) && p[0] ? p[0].userId : null));
      listen("active-share-change", (p) => emit("shareChange", p.state === "Active" ? p.userId : null));
      listen("passively-stop-share", () => emit("shareChange", null));
      listen("chat-on-message", (p) => emit("chat", { from: p.sender?.name ?? "Member", text: p.message ?? "", at: p.timestamp ?? Date.now() }));
      listen("connection-change", (p) => {
        if (!joined && p.state === "Closed") return;   // we chose to leave
        const map: Record<string, "connected" | "reconnecting" | "closed" | "failed"> = {
          Connected: "connected", Reconnecting: "reconnecting", Closed: "closed", Fail: "failed",
        };
        emit("connection", map[p.state] ?? "connected", p.reason);
      });
      listen("subsession-state-change", (p) => {
        breakoutState = STATUS[p.status] ?? "not_started";
        if (breakoutState !== "not_started") pendingRooms = [];
        emit("breakoutState", breakoutState);
        emit("breakoutRooms", readRooms());
      });
      listen("subsession-user-update", () => emit("breakoutRooms", readRooms()));
      listen("main-session-user-updated", () => emit("breakoutRooms", readRooms()));
      listen("subsession-invite-to-join", (p) => emit("breakoutInvite", { id: p.subsessionId, name: roomName(p.subsessionName) }));
      listen("subsession-broadcast-message", (p) => emit("breakoutBroadcast", { from: "Facilitator", text: p.message ?? "" }));
      listen("subsession-countdown", (p) => emit("breakoutCountdown", p.countdown ?? 0));
      listen("subsession-ask-for-help", (p) => emit("breakoutHelpRequest", {
        userId: p.userId, name: p.displayName ?? "Member", roomId: p.subsessionId, roomName: roomName(p.subsessionName),
      }));
      listen("subsession-ask-for-help-response", (p) => emit("breakoutHelpResponse", HELP[p.result] ?? "received"));

      emitParticipants();
      emit("connection", "connected");

      // Audio and camera start in the background, so an unanswered (or blocked)
      // permission prompt can't leave someone stuck on "Connecting…".
      // Audio joins muted (product rule: mic off). If the microphone is
      // refused, fall back to listen-only so they can still hear everyone.
      void (async () => {
        try { await stream.startAudio({ mute: !opts.micOn }); }
        catch { try { await stream.startAudio({ speakerOnly: true }); } catch { /* user can retry from the mic button */ } }
        if (opts.cameraOn) { try { await stream.startVideo(); } catch { /* camera blocked: stays off */ } }
        if (joined) emitParticipants();
      })();
    },

    async leave(endForAll = false) {
      if (!joined) return;
      joined = false;   // first, so our own leave isn't reported as "the meeting has ended"
      try { await client.leave(endForAll && engine.isHost()); } catch { /* already gone */ }
    },

    async startCamera() { await stream?.startVideo(); emitParticipants(); },
    async stopCamera() { await stream?.stopVideo(); emitParticipants(); },
    async mute() {
      if (!stream) return;
      if (client.getCurrentUserInfo?.()?.audio === "") await stream.startAudio({ mute: true });
      else await stream.muteAudio();
      emitParticipants();
    },
    async unmute() {
      if (!stream) return;
      if (client.getCurrentUserInfo?.()?.audio === "") await stream.startAudio();
      else await stream.unmuteAudio();
      emitParticipants();
    },
    screenShareNeedsVideoElement: () => !!stream?.isStartShareScreenWithVideoElement?.(),
    async startScreenShare(target) { await stream?.startShareScreen(target); },
    async stopScreenShare() { await stream?.stopShareScreen(); },

    async attachVideo(participantId, container) {
      const el = await stream?.attachVideo(participantId, VIDEO_360P);
      if (el && el instanceof HTMLElement) container.appendChild(el);
      return () => {
        stream?.detachVideo(participantId).then((r: any) => {
          (Array.isArray(r) ? r : [r]).forEach((e: any) => e?.remove?.());
        }).catch(() => undefined);
      };
    },
    async attachShare(participantId, container) {
      const el = await stream?.attachShareView?.(participantId);
      if (el && el instanceof HTMLElement) container.appendChild(el);
      return () => {
        Promise.resolve(stream?.detachShareView?.(participantId)).then((r: any) => {
          (Array.isArray(r) ? r : [r]).forEach((e: any) => e?.remove?.());
        }).catch(() => undefined);
      };
    },

    participants,
    me: () => {
      const u = joined ? client.getCurrentUserInfo?.() : null;
      return u ? toParticipant(u) : null;
    },
    isHost: () => !!(client.isHost?.() || client.isManager?.()),
    async muteParticipant(id) { await stream?.muteAudio(id); },
    async removeParticipant(id) { await client.removeUser(id); },
    async sendChat(text) { await client.getChatClient().sendToAll(text); },

    breakouts: {
      supported: () => !!subsession,
      state: () => breakoutState,
      rooms: readRooms,
      current: () => {
        const c = subsession?.getCurrentSubsession?.();
        return c?.subsessionId ? { id: c.subsessionId, name: roomName(c.subsessionName) } : null;
      },
      async create(count, assign) {
        const res = await subsession.createSubsessions(count, assign === "auto" ? 1 : 2);
        if (res instanceof Error) throw res;
        pendingRooms = (res as any[]).map((r) => ({
          id: r.subsessionId,
          name: roomName(r.subsessionName),
          participants: (r.userList ?? []).map((u: any) => ({ id: u.userId, name: u.displayName ?? "Member" })),
        }));
        emit("breakoutRooms", pendingRooms);
        return pendingRooms;
      },
      async assign(participantId, roomId) {
        if (breakoutState === "open") {
          await subsession.assignUserToSubsession(participantId, roomId);
          emit("breakoutRooms", readRooms());
          return;
        }
        // Before opening: move them in our local list
        const who = participants().find((p) => p.id === participantId);
        pendingRooms = pendingRooms.map((r) => ({
          ...r,
          participants: [
            ...r.participants.filter((p) => p.id !== participantId),
            ...(r.id === roomId && who ? [{ id: who.id, name: who.name }] : []),
          ],
        }));
        emit("breakoutRooms", pendingRooms);
      },
      async open({ minutes, autoReturn = true }) {
        const list = pendingRooms.map((r) => ({
          subsessionId: r.id,
          subsessionName: r.name,
          userList: r.participants.map((p) => ({ userId: p.id })),
        }));
        await subsession.openSubsessions(list, {
          isAutoJoinSubsession: true,
          isBackToMainSessionEnabled: true,
          isTimerEnabled: !!minutes,
          timerDuration: minutes ? minutes * 60 : 1800,
          isTimerAutoEnabled: !!minutes && autoReturn,
          waitSeconds: 60,
        });
      },
      async closeAll() { await subsession.closeAllSubsessions(); },
      async broadcast(text) { await subsession.broadcast(text); },
      async join(roomId) { await subsession.joinSubsession(roomId); emit("breakoutCurrent", engine.breakouts.current()); },
      async leave() { await subsession.leaveSubsession(); emit("breakoutCurrent", null); },
      async askForHelp() { await subsession.askForHelp(); },
    },

    on(event, cb) {
      (listeners[event] ??= new Set() as any).add(cb as any);
      return () => { listeners[event]?.delete(cb as any); };
    },

    destroy() {
      offs.forEach((off) => off());
      offs.length = 0;
      if (joined) { client.leave().catch(() => undefined); joined = false; }
      try { ZoomVideo.destroyClient?.(); } catch { /* ignore */ }
    },
  };

  return engine;
}
