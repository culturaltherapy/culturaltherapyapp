"use client";
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useLiveTable } from "@/lib/realtime";
import { uploadDmVoice } from "@/lib/hooks/useDmVoice";

export type DmThread = {
  id: string;
  user_a: string;
  user_b: string;
  last_message_at: string | null;
  created_at: string;
  other?: { id: string; alias: string | null; avatar_url: string | null; last_seen_at: string | null } | null;
  unread_count?: number;
  last_message?: { body: string; sender_id: string; created_at: string; media_kind?: string | null } | null;
};

export type DmMessage = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  /** Old records only; the app no longer uses it (migration 058) */
  read_at: string | null;
  /** When the other person read it. Only set when both people have read receipts on. */
  seen_at: string | null;
  /** A voice note (migration 062); body is then optional words alongside it */
  media_kind?: "audio" | null;
  media_path?: string | null;
  media_duration_s?: number | null;
};

// ─────────────────────────────────────────────────────────────────
// Threads list (sidebar)
// ─────────────────────────────────────────────────────────────────
export function useMyDmThreads() {
  // Live: any new message or conversation of mine updates the list (the
  // database only sends me rows from my own conversations)
  const keys = [["dm_threads", "mine"]];
  useLiveTable({ name: "dm_inbox_msgs", table: "dm_messages", queryKeys: keys });
  useLiveTable({ name: "dm_inbox_threads", table: "dm_threads", queryKeys: keys });
  return useQuery({
    queryKey: ["dm_threads", "mine"],
    queryFn: async (): Promise<DmThread[]> => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];

      const { data: { session } } = await supa.auth.getSession();
      if (!session) return [];
      const me = session.user.id;

      const { data: threads, error } = await (supa as any)
        .from("dm_threads")
        .select("*")
        .order("last_message_at", { ascending: false, nullsFirst: false });

      if (error) {
        console.error("useMyDmThreads error:", error.message);
        return [];
      }
      if (!threads || threads.length === 0) return [];

      // Hydrate other party profiles
      const otherIds = threads.map((t: any) => (t.user_a === me ? t.user_b : t.user_a));
      const uniqueOtherIds = Array.from(new Set(otherIds));
      const { data: profiles } = await (supa as any)
        .from("profiles")
        .select("id, alias, avatar_url, last_seen_at")
        .in("id", uniqueOtherIds);
      const profMap = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));

      // Unread counts come from each member's own read position (migration 058)
      const { data: counts } = await (supa as any).rpc("my_dm_unread_counts");
      const unreadMap = new Map<string, number>((counts ?? []).map((c: any) => [c.thread_id, c.unread]));

      // Last message per thread
      const enriched = await Promise.all(threads.map(async (t: any) => {
        const otherId = t.user_a === me ? t.user_b : t.user_a;

        const { data: lastMsg } = await (supa as any)
          .from("dm_messages")
          .select("body, sender_id, created_at, media_kind")
          .eq("thread_id", t.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        return {
          ...t,
          other: profMap.get(otherId) ?? null,
          last_message: lastMsg ?? null,
          unread_count: unreadMap.get(t.id) ?? 0,
        } as DmThread;
      }));

      return enriched;
    },
    refetchOnWindowFocus: true,
  });
}

// ─────────────────────────────────────────────────────────────────
// Single-thread messages with realtime subscription
// ─────────────────────────────────────────────────────────────────
export function useThreadMessages(threadId: string | null) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["dm_messages", threadId],
    enabled: !!threadId,
    queryFn: async (): Promise<DmMessage[]> => {
      const supa = getSupabaseBrowser();
      if (!supa || !threadId) return [];

      const { data, error } = await (supa as any)
        .from("dm_messages")
        .select("*")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("useThreadMessages error:", error.message);
        return [];
      }
      return (data ?? []) as DmMessage[];
    },
  });

  // Live: new messages appear straight away; read receipts update too.
  // Reconnects and waking the phone catch up on anything missed.
  useLiveTable({
    name: "dm_thread",
    table: "dm_messages",
    filter: threadId ? `thread_id=eq.${threadId}` : null,
    queryKeys: [["dm_messages", threadId], ["dm_threads", "mine"]],
    onChange: (c) => {
      if (c.eventType !== "INSERT" || !threadId) return;
      qc.setQueryData<DmMessage[]>(["dm_messages", threadId], (cur) => {
        const next = cur ?? [];
        // De-dupe in case we got the optimistic + realtime row
        if (next.some((m) => m.id === c.new.id)) return next;
        return [...next, c.new as DmMessage];
      });
    },
  });

  return query;
}

// ─────────────────────────────────────────────────────────────────
// Send a message
// ─────────────────────────────────────────────────────────────────
export function useSendDm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ threadId, body, voice }: {
      threadId: string;
      body: string;
      /** A voice note recorded in the browser (up to 5 minutes) */
      voice?: { blob: Blob; durationS: number };
    }) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data: { session } } = await supa.auth.getSession();
      if (!session) throw new Error("Not signed in");

      let media: Record<string, unknown> = {};
      if (voice) {
        const up = await uploadDmVoice(threadId, session.user.id, voice.blob);
        media = {
          media_kind: "audio",
          media_path: up.path,
          media_mime: up.mime,
          media_duration_s: Math.round(voice.durationS),
        };
      }

      const { data, error } = await (supa as any)
        .from("dm_messages")
        .insert({
          thread_id: threadId,
          sender_id: session.user.id,
          body: body.trim(),
          ...media,
        })
        .select()
        .single();
      if (error) throw error;
      return data as DmMessage;
    },
    onSuccess: (msg) => {
      // Optimistic: append immediately
      qc.setQueryData<DmMessage[]>(["dm_messages", msg.thread_id], (cur) => {
        const next = cur ?? [];
        if (next.some((m) => m.id === msg.id)) return next;
        return [...next, msg];
      });
      qc.invalidateQueries({ queryKey: ["dm_threads", "mine"] });
    },
  });
}

// ─────────────────────────────────────────────────────────────────
// Find or create a thread with someone
// ─────────────────────────────────────────────────────────────────
export function useOrCreateThreadWith() {
  return useMutation({
    mutationFn: async (otherUserId: string) => {
      const supa = getSupabaseBrowser();
      if (!supa) throw new Error("Not configured");
      const { data, error } = await (supa as any).rpc("get_or_create_dm_thread", {
        p_other_user_id: otherUserId,
      });
      if (error) throw error;
      return data as string; // thread id
    },
  });
}

// ─────────────────────────────────────────────────────────────────
// Mark all messages in a thread as read (for current user as recipient)
// ─────────────────────────────────────────────────────────────────
export function useMarkThreadRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (threadId: string) => {
      const supa = getSupabaseBrowser();
      if (!supa) return;
      // Also tells the sender "Seen", if both people have read receipts on
      const { error } = await (supa as any).rpc("mark_dm_thread_read", { p_thread: threadId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dm_threads", "mine"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
}

// ─────────────────────────────────────────────────────────────────
// "typing…" over a private channel only the two people can join
// (migration 058). Nothing is stored.
// ─────────────────────────────────────────────────────────────────
export function useDmTyping(threadId: string | null, me: string | null | undefined) {
  const [otherTyping, setOtherTyping] = React.useState(false);
  const channelRef = React.useRef<any>(null);
  const lastSent = React.useRef(0);
  const clearTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    const supa: any = getSupabaseBrowser();
    if (!supa || !threadId || !me) return;
    const topic = `dm-typing:${threadId}`;
    for (const ch of supa.getChannels?.() ?? []) {
      if (ch.topic === `realtime:${topic}`) supa.removeChannel(ch);
    }
    const ch = supa
      .channel(topic, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }: any) => {
        if (!payload || payload.user_id === me) return;
        if (clearTimer.current) clearTimeout(clearTimer.current);
        setOtherTyping(!!payload.typing);
        // If they stop without saying so (closed the app), clear it
        if (payload.typing) clearTimer.current = setTimeout(() => setOtherTyping(false), 6000);
      })
      .subscribe();
    channelRef.current = ch;
    return () => {
      if (clearTimer.current) clearTimeout(clearTimer.current);
      ch.send({ type: "broadcast", event: "typing", payload: { user_id: me, typing: false } }).catch(() => undefined);
      supa.removeChannel(ch);
      channelRef.current = null;
      setOtherTyping(false);
    };
  }, [threadId, me]);

  /** Call on each keystroke; sends at most every 2.5 seconds. */
  const typing = React.useCallback(() => {
    const now = Date.now();
    if (!channelRef.current || now - lastSent.current < 2500) return;
    lastSent.current = now;
    channelRef.current.send({ type: "broadcast", event: "typing", payload: { user_id: me, typing: true } }).catch(() => undefined);
  }, [me]);

  /** Call when the message is sent or the box is cleared. */
  const stopped = React.useCallback(() => {
    lastSent.current = 0;
    channelRef.current?.send({ type: "broadcast", event: "typing", payload: { user_id: me, typing: false } }).catch(() => undefined);
  }, [me]);

  return { otherTyping, typing, stopped };
}
