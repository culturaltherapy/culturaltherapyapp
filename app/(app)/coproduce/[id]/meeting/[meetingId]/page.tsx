"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { useCoproSpace } from "@/lib/hooks/useCopro";
import { useCoproMeeting } from "@/lib/hooks/useCoproMeetings";
import { useCoproAvailable } from "@/components/copro/shared";
import type { NetworkKind } from "@/lib/networks";

// The meeting room uses the video SDK, which only runs in the browser
const MeetingRoom = dynamic(() => import("@/components/copro/MeetingRoom").then((m) => m.MeetingRoom), {
  ssr: false,
  loading: () => <p className="text-sm text-ink3 py-10">Getting the meeting ready…</p>,
});

export default function MeetingPage() {
  const { id, meetingId } = useParams<{ id: string; meetingId: string }>();
  const { data: space, isLoading: spaceLoading } = useCoproSpace(id);
  const { data: meeting, isLoading: meetingLoading } = useCoproMeeting(meetingId);
  const network = ((space?.networks?.[0]) ?? "lived_experience") as NetworkKind;
  const { available, isModerator, loading } = useCoproAvailable(network);

  if (spaceLoading || meetingLoading || loading) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 rounded-full border-2 border-terracotta border-t-transparent animate-spin" /></div>;
  }
  if (!space || !meeting || meeting.space_id !== space.id || !available || (!space.myRole && !isModerator)) {
    return (
      <div className="py-16 text-center">
        <p className="font-display text-xl">This meeting isn't available.</p>
        <Link href={`/coproduce/${id}`} className="mt-3 inline-block text-terracotta hover:underline">Back to the space</Link>
      </div>
    );
  }
  return (
    <div>
      <Link href={`/coproduce/${space.id}?tab=meetings`} className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5 mb-3">
        <Icon name="arrowLeft" size={14} /> {space.title}
      </Link>
      <MeetingRoom space={space} meeting={meeting} />
    </div>
  );
}
