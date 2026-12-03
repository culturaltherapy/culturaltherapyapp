"use client";
// While the Academy is hidden (lib/features.ts), members who follow an old
// link see a short note; moderators can still open it to work on it.

import Link from "next/link";
import { ACADEMY_VISIBLE } from "@/lib/features";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import { useSession } from "@/lib/hooks/useSession";

export default function AcademyLayout({ children }: { children: React.ReactNode }) {
  const { loading } = useSession();
  const isModerator = useIsModerator();

  if (ACADEMY_VISIBLE) return <>{children}</>;
  if (loading) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" /></div>;
  }
  if (isModerator) {
    return (
      <>
        <p className="mb-4 text-xs text-ochre">Moderator preview: the Academy is hidden from members while it's being co-produced.</p>
        {children}
      </>
    );
  }
  return (
    <div className="max-w-prose">
      <p className="eyebrow">Peer Support Academy</p>
      <h1 className="font-display text-3xl mt-2">Coming soon.</h1>
      <p className="text-ink2 mt-2">
        The Academy is being co-produced with people who've lived it, and will open once it's ready.
      </p>
      <Link href="/home" className="mt-4 inline-block text-terracotta hover:underline">Back to home</Link>
    </div>
  );
}
