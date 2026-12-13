"use client";

import * as React from "react";
import Link from "next/link";
import { useProfileViewers } from "@/lib/hooks/useProfileViews";
import { useSession } from "@/lib/hooks/useSession";
import { Avatar } from "@/components/ui/Avatar";
import { timeAgo } from "@/lib/utils";

/**
 * Who has viewed the signed-in member's profile. `compact` is the short card
 * on your own profile; the full list is at /profile/viewers.
 */
export function ViewedYou({ compact = false }: { compact?: boolean }) {
  const { profile } = useSession();
  const on = (profile as any)?.show_profile_views !== false;
  const { data: viewers = [], isLoading } = useProfileViewers(compact ? 5 : 200, on);

  const off = (
    <p className="text-sm text-ink3 mt-1">
      You&apos;ve turned this off, so you browse profiles privately and can&apos;t see who viewed yours.{" "}
      <Link href="/profile/edit?section=contact" className="text-terracotta hover:underline">Change this</Link>
    </p>
  );

  const list = (
    <ul className={compact ? "mt-3 space-y-2.5" : "mt-4 divide-y divide-line"}>
      {viewers.map((v) => (
        <li key={v.viewer_id} className={compact ? "" : "py-3"}>
          <Link href={`/profile/${v.viewer_id}`} className="flex items-center gap-3 hover:opacity-80">
            <Avatar name={v.alias ?? "?"} src={v.avatar_url} size={compact ? 32 : 40} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-ink truncate">{v.alias ?? "A member"}</span>
              <span className="block text-xs text-ink3">
                {timeAgo(v.last_viewed_at)}
                {!compact && v.view_count > 1 ? ` · ${v.view_count} visits` : ""}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  if (compact) {
    return (
      <div className="surface p-5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-lg">Viewed you</h3>
          {on && viewers.length > 0 && (
            <Link href="/profile/viewers" className="text-sm text-terracotta hover:underline">See all</Link>
          )}
        </div>
        {!on ? off
          : isLoading ? <p className="text-sm text-ink3 mt-1">Loading…</p>
          : viewers.length === 0 ? <p className="text-sm text-ink3 mt-1">No one yet.</p>
          : list}
      </div>
    );
  }

  return (
    <div>
      {!on ? off
        : isLoading ? <p className="text-sm text-ink3 mt-4">Loading…</p>
        : viewers.length === 0 ? <p className="text-sm text-ink3 mt-4">No one has viewed your profile yet.</p>
        : list}
      {on && (
        <p className="text-xs text-ink3 mt-6">
          You see members who looked at your profile, and they see when you look at theirs. You can turn this
          off in <Link href="/profile/edit?section=contact" className="text-terracotta hover:underline">Edit profile</Link>,
          and then you browse privately too. Moderators&apos; visits aren&apos;t shown.
        </p>
      )}
    </div>
  );
}
