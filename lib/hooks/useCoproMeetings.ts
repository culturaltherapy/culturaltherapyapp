"use client";
// Co-production phase 4 (migration 041): meetings, attendance, action items.

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type CoproMeeting = {
  id: string;
  space_id: string;
  title: string;
  description: string | null;
  scheduled_for: string;
  duration_minutes: number;
  agenda_note_id: string | null;
  status: "scheduled" | "live" | "ended" | "cancelled";
  created_by: string;
  started_at: string | null;
  ended_at: string | null;
  alias: string;
};

export type ActionItem = {
  id: string;
  space_id: string;
  meeting_id: string | null;
  title: string;
  owner_id: string | null;
  due_date: string | null;
  done: boolean;
  created_by: string;
  created_at: string;
  ownerAlias: string | null;
};

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

async function session() {
  const supa = getSupabaseBrowser();
  if (!supa) return { supa: null as any, uid: null as string | null };
  const { data: { session } } = await supa.auth.getSession();
  return { supa: supa as any, uid: session?.user?.id ?? null };
}

/** Is a meeting open to join now? (from 15 minutes before until it ends) */
export function meetingJoinable(m: CoproMeeting, now = Date.now()) {
  if (m.status === "ended" || m.status === "cancelled") return false;
  if (m.status === "live") return true;
  const start = new Date(m.scheduled_for).getTime();
  return now >= start - 15 * 60_000 && now <= start + m.duration_minutes * 60_000 + 60 * 60_000;
}

export function useCoproMeetings(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_meetings", spaceId],
    enabled: !!spaceId,
    refetchInterval: 60_000,
    queryFn: async (): Promise<CoproMeeting[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_meetings")
        .select("id, space_id, title, description, scheduled_for, duration_minutes, agenda_note_id, status, created_by, started_at, ended_at, profiles(alias)")
        .eq("space_id", spaceId)
        .order("scheduled_for", { ascending: true });
      if (error) throw error;
      return (data ?? []).map((m: any) => ({ ...m, alias: one<any>(m.profiles)?.alias ?? "Member" }));
    },
  });
}

export function useCoproMeeting(meetingId: string | undefined) {
  return useQuery({
    queryKey: ["copro_meeting", meetingId],
    enabled: !!meetingId,
    queryFn: async (): Promise<CoproMeeting | null> => {
      const { supa } = await session();
      if (!supa || !meetingId) return null;
      const { data, error } = await supa
        .from("copro_meetings")
        .select("id, space_id, title, description, scheduled_for, duration_minutes, agenda_note_id, status, created_by, started_at, ended_at, profiles(alias)")
        .eq("id", meetingId)
        .maybeSingle();
      if (error) throw error;
      return data ? { ...data, alias: one<any>(data.profiles)?.alias ?? "Member" } : null;
    },
  });
}

function useInvalidateMeetings() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["copro_meetings"] });
    qc.invalidateQueries({ queryKey: ["copro_meeting"] });
  };
}

export function useScheduleMeeting() {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: async (v: {
      spaceId: string; title: string; description?: string; scheduledFor: string;
      durationMinutes: number; agendaNoteId?: string | null;
    }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { data, error } = await supa.from("copro_meetings").insert({
        space_id: v.spaceId, title: v.title.trim(), description: v.description?.trim() || null,
        scheduled_for: v.scheduledFor, duration_minutes: v.durationMinutes,
        agenda_note_id: v.agendaNoteId || null, created_by: uid,
      }).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: invalidate,
  });
}

export function useUpdateMeeting() {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: async (v: { id: string; patch: Partial<Pick<CoproMeeting, "title" | "description" | "scheduled_for" | "duration_minutes" | "agenda_note_id">> }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_meetings").update(v.patch).eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useSetMeetingStatus() {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: async (v: { id: string; status: "live" | "ended" | "cancelled" }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.rpc("set_copro_meeting_status", { p_meeting: v.id, p_status: v.status });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteMeeting() {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: async (v: { id: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_meetings").delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export type VideoTicket = {
  engine: string;
  token: string;
  topic: string;
  userName: string;
  canHost: boolean;
  asModerator: boolean;
};

/** A short-lived pass to join a meeting, from the video-token Edge Function. */
export async function getVideoTicket(meetingId: string): Promise<VideoTicket> {
  const { supa } = await session();
  if (!supa) throw new Error("Meetings need a connection to the app's database.");
  let { data, error } = await supa.functions.invoke("video-token", { body: { meetingId } });
  // 401: the sign-in this browser holds has ended on the server (e.g. signed
  // out elsewhere) though its pass hasn't run out yet. Try a fresh one once.
  if (error && error.context?.status === 401) {
    const { error: refreshError } = await supa.auth.refreshSession();
    if (refreshError) {
      await supa.auth.signOut({ scope: "local" });
      throw new Error("Your sign-in has ended. Please sign in again.");
    }
    ({ data, error } = await supa.functions.invoke("video-token", { body: { meetingId } }));
  }
  if (error) {
    let message = "We couldn't get you into the meeting.";
    try { message = (await error.context?.json())?.error ?? message; } catch { /* keep default */ }
    throw new Error(message);
  }
  return data as VideoTicket;
}

export async function recordMeetingJoin(meetingId: string): Promise<string | null> {
  const { supa } = await session();
  if (!supa) return null;
  const { data } = await supa.rpc("record_copro_meeting_join", { p_meeting: meetingId });
  return (data as string) ?? null;
}

export async function recordMeetingLeave(attendanceId: string) {
  const { supa } = await session();
  if (!supa) return;
  await supa.rpc("record_copro_meeting_leave", { p_attendance: attendanceId });
}

// ── Action items ───────────────────────────────────────────────────────────

export function useActionItems(spaceId: string | undefined) {
  return useQuery({
    queryKey: ["copro_action_items", spaceId],
    enabled: !!spaceId,
    queryFn: async (): Promise<ActionItem[]> => {
      const { supa } = await session();
      if (!supa || !spaceId) return [];
      const { data, error } = await supa
        .from("copro_action_items")
        .select("id, space_id, meeting_id, title, owner_id, due_date, done, created_by, created_at, owner:profiles!copro_action_items_owner_id_fkey(alias)")
        .eq("space_id", spaceId)
        .order("done")
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at");
      if (error) throw error;
      return (data ?? []).map((a: any) => ({ ...a, ownerAlias: one<any>(a.owner)?.alias ?? null }));
    },
  });
}

function useInvalidateActions() {
  const qc = useQueryClient();
  return (spaceId: string) => qc.invalidateQueries({ queryKey: ["copro_action_items", spaceId] });
}

export function useAddActionItem() {
  const invalidate = useInvalidateActions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; title: string; ownerId?: string | null; dueDate?: string | null; meetingId?: string | null }) => {
      const { supa, uid } = await session();
      if (!supa || !uid) throw new Error("Please sign in again.");
      const { error } = await supa.from("copro_action_items").insert({
        space_id: v.spaceId, title: v.title.trim(), owner_id: v.ownerId || null,
        due_date: v.dueDate || null, meeting_id: v.meetingId || null, created_by: uid,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

export function useUpdateActionItem() {
  const invalidate = useInvalidateActions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; id: string; patch: Partial<Pick<ActionItem, "done" | "owner_id" | "due_date" | "title">> }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_action_items").update(v.patch).eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

export function useDeleteActionItem() {
  const invalidate = useInvalidateActions();
  return useMutation({
    mutationFn: async (v: { spaceId: string; id: string }) => {
      const { supa } = await session();
      if (!supa) return;
      const { error } = await supa.from("copro_action_items").delete().eq("id", v.id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => invalidate(v.spaceId),
  });
}

/** Participant-minutes of video this month (moderators only). */
export function useVideoMinutes(enabled: boolean) {
  return useQuery({
    queryKey: ["copro_video_minutes"],
    enabled,
    queryFn: async (): Promise<{ network: string; participant_minutes: number }[]> => {
      const { supa } = await session();
      if (!supa) return [];
      const { data, error } = await supa.rpc("copro_video_minutes");
      if (error) throw error;
      return (data ?? []).map((r: any) => ({ network: r.network, participant_minutes: Number(r.participant_minutes) }));
    },
  });
}

/**
 * Participant-minutes since the video plan started, month by month (moderators
 * only). An estimate from our attendance records; Zoom's usage page is exact.
 */
export function useVideoMinutesSince(since: string, enabled: boolean) {
  return useQuery({
    queryKey: ["copro_video_minutes_since", since],
    enabled,
    queryFn: async (): Promise<{ month: string; minutes: number }[]> => {
      const { supa } = await session();
      if (!supa) return [];
      const months: string[] = [];
      const d = new Date(since.slice(0, 7) + "-01T00:00:00Z");
      const now = new Date();
      while (d <= now && months.length < 36) {
        months.push(d.toISOString().slice(0, 10));
        d.setUTCMonth(d.getUTCMonth() + 1);
      }
      const results = await Promise.all(months.map(async (m) => {
        const { data, error } = await supa.rpc("copro_video_minutes", { p_month: m });
        if (error) throw error;
        const minutes = (data ?? []).reduce((n: number, r: any) => n + Number(r.participant_minutes), 0);
        return { month: m, minutes };
      }));
      return results;
    },
  });
}

// ── Meeting chat (migration 043) ───────────────────────────────────────────
// Chat lives in our own database, not in the video service, so the video
// provider never receives it. Deleted automatically after 12 months.

export type MeetingMessage = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  from: string;
  mine: boolean;
};

export function useMeetingChat(meetingId: string | undefined) {
  const qc = useQueryClient();
  const key = ["copro_meeting_messages", meetingId];
  const instance = React.useId().replace(/[^a-zA-Z0-9]/g, "");

  React.useEffect(() => {
    const supa = getSupabaseBrowser() as any;
    if (!supa || !meetingId) return;
    const ch = supa
      .channel(`copro_meeting_messages_${meetingId}_${instance}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "copro_meeting_messages", filter: `meeting_id=eq.${meetingId}` },
        () => qc.invalidateQueries({ queryKey: key }))
      .subscribe();
    return () => { supa.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId, instance]);

  return useQuery({
    queryKey: key,
    enabled: !!meetingId,
    queryFn: async (): Promise<MeetingMessage[]> => {
      const { supa, uid } = await session();
      if (!supa || !meetingId) return [];
      const { data, error } = await supa
        .from("copro_meeting_messages")
        .select("id, author_id, body, created_at, as_moderator, profiles(alias)")
        .eq("meeting_id", meetingId)
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) throw error;
      return (data ?? []).map((m: any) => ({
        id: m.id,
        author_id: m.author_id,
        body: m.body,
        created_at: m.created_at,
        from: m.as_moderator ? "Moderator" : one<any>(m.profiles)?.alias ?? "Member",
        mine: m.author_id === uid,
      }));
    },
  });
}

export function useSendMeetingMessage(meetingId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const { supa, uid } = await session();
      if (!supa || !uid || !meetingId) return;
      const { error } = await supa
        .from("copro_meeting_messages")
        .insert({ meeting_id: meetingId, author_id: uid, body: body.trim().slice(0, 1000) });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["copro_meeting_messages", meetingId] }),
  });
}
