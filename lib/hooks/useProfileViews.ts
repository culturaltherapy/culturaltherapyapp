"use client";
// "Viewed you" (migration 057). The database decides what counts: views by
// moderators, by or of members who've turned it off, and between people who
// can't see each other are never recorded or shown.

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";

/** Records that the signed-in member opened this profile (once per page visit). */
export function useRecordProfileView(targetId: string | null | undefined) {
  const done = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!targetId || done.current === targetId) return;
    done.current = targetId;
    const supa = getSupabaseBrowser();
    if (!supa) return;
    (supa as any).rpc("record_profile_view", { p_target: targetId }).then(() => undefined, () => undefined);
  }, [targetId]);
}

export type ProfileViewer = {
  viewer_id: string;
  alias: string | null;
  avatar_url: string | null;
  last_viewed_at: string;
  view_count: number;
};

/** Who has viewed the signed-in member's profile, most recent first. */
export function useProfileViewers(limit = 100, enabled = true) {
  return useQuery({
    queryKey: ["profile_viewers", limit],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<ProfileViewer[]> => {
      const supa = getSupabaseBrowser();
      if (!supa) return [];
      const { data, error } = await (supa as any).rpc("my_profile_viewers", { p_limit: limit });
      if (error) throw error;
      return (data ?? []) as ProfileViewer[];
    },
  });
}
