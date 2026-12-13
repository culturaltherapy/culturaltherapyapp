"use client";

import Link from "next/link";
import { ViewedYou } from "@/components/profile/ViewedYou";

export default function ProfileViewersPage() {
  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
      <Link href="/profile" className="text-sm text-ink3 hover:text-ink">&larr; My profile</Link>
      <h1 className="font-display text-3xl mt-2">Viewed you</h1>
      <p className="text-ink2 mt-1">Members who have looked at your profile, most recent first.</p>
      <ViewedYou />
    </div>
  );
}
