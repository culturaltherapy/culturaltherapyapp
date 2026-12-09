"use client";
// A co-production video meeting, drawn entirely by us on top of the video
// engine (Zoom Video SDK today). The crisis banner stays above it, and a
// crisis button is always in the controls, including in breakout rooms.

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { cn } from "@/lib/utils";
import { useCrisisPanel } from "@/lib/stores/crisis";
import { createVideoEngine, type VideoEngine, type Participant, type BreakoutRoom, type BreakoutState } from "@/lib/copro/video";
import type { CoproSpace } from "@/lib/hooks/useCopro";
import { useCreateCoproNote } from "@/lib/hooks/useCoproNotes";
import {
  getVideoTicket, recordMeetingJoin, recordMeetingLeave, useSetMeetingStatus, useUpdateMeeting,
  useMeetingChat, useSendMeetingMessage, type CoproMeeting, type MeetingMessage,
} from "@/lib/hooks/useCoproMeetings";
import { ActionItems } from "@/components/copro/MeetingsTab";

const NoteEditor = dynamic(() => import("@/components/copro/NoteEditor").then((m) => m.NoteEditor), {
  ssr: false,
  loading: () => <p className="text-sm text-ink3">Opening notes…</p>,
});

type Phase = "prejoin" | "joining" | "in" | "left" | "error";
type Panel = "notes" | "chat" | "people" | "breakouts" | "actions" | null;

export function MeetingRoom({ space, meeting }: { space: CoproSpace; meeting: CoproMeeting }) {
  const router = useRouter();
  const [phase, setPhase] = React.useState<Phase>("prejoin");
  const [error, setError] = React.useState<string | null>(null);
  const [cameraOn, setCameraOn] = React.useState(true);   // product rule: camera on when joining
  const [engine, setEngine] = React.useState<VideoEngine | null>(null);
  const [asModerator, setAsModerator] = React.useState(false);
  const attendanceRef = React.useRef<string | null>(null);
  const setStatus = useSetMeetingStatus();
  const backHref = `/coproduce/${space.id}?tab=meetings`;

  async function join() {
    setPhase("joining");
    setError(null);
    try {
      const ticket = await getVideoTicket(meeting.id);
      const e = await createVideoEngine(ticket.engine);
      await e.join({ token: ticket.token, topic: ticket.topic, userName: ticket.userName, cameraOn, micOn: false });
      setAsModerator(ticket.asModerator);
      setEngine(e);
      attendanceRef.current = await recordMeetingJoin(meeting.id);
      if (meeting.status === "scheduled" && ticket.canHost) setStatus.mutate({ id: meeting.id, status: "live" });
      setPhase("in");
    } catch (e: any) {
      setError(e?.message ?? "We couldn't connect you to the meeting.");
      setPhase("error");
    }
  }

  const leave = React.useCallback(async (endForAll = false) => {
    if (attendanceRef.current) { recordMeetingLeave(attendanceRef.current); attendanceRef.current = null; }
    if (endForAll) setStatus.mutate({ id: meeting.id, status: "ended" });
    await engine?.leave(endForAll);
    engine?.destroy();
    setEngine(null);
    setPhase("left");
  }, [engine, meeting.id, setStatus]);

  // Leaving the page counts as leaving the meeting
  React.useEffect(() => {
    const onUnload = () => { if (attendanceRef.current) recordMeetingLeave(attendanceRef.current); };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      onUnload();
      engine?.destroy();
    };
  }, [engine]);

  if (phase === "prejoin" || phase === "joining" || phase === "error") {
    return (
      <PreJoin
        meeting={meeting}
        cameraOn={cameraOn}
        setCameraOn={setCameraOn}
        joining={phase === "joining"}
        error={error}
        onJoin={join}
        onBack={() => router.push(backHref)}
      />
    );
  }
  if (phase === "left" || !engine) {
    return (
      <div className="max-w-prose py-10">
        <h1 className="font-display text-3xl">You've left the meeting.</h1>
        <div className="mt-4 flex gap-2">
          <Button onClick={() => setPhase("prejoin")}>Rejoin</Button>
          <Button variant="outline" onClick={() => router.push(backHref)}>Back to the space</Button>
        </div>
      </div>
    );
  }
  return <InMeeting space={space} meeting={meeting} engine={engine} asModerator={asModerator} onLeave={leave} />;
}

// ── Before joining ─────────────────────────────────────────────────────────

function PreJoin({ meeting, cameraOn, setCameraOn, joining, error, onJoin, onBack }: {
  meeting: CoproMeeting; cameraOn: boolean; setCameraOn: (v: boolean) => void;
  joining: boolean; error: string | null; onJoin: () => void; onBack: () => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [camError, setCamError] = React.useState<string | null>(null);

  // Camera preview (released before joining so the meeting can use it)
  React.useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (cameraOn && !joining && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
        setCamError(null);
      }).catch(() => setCamError("We can't see your camera. You can still join with it off."));
    }
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [cameraOn, joining]);

  return (
    <div className="max-w-2xl mx-auto">
      <p className="eyebrow">Joining</p>
      <h1 className="font-display text-3xl sm:text-4xl mt-1 leading-tight">{meeting.title}</h1>
      <div className="mt-5 surface overflow-hidden">
        <div className="aspect-video bg-[#1c1612] flex items-center justify-center">
          {cameraOn && !camError
            ? <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-contain -scale-x-100" />
            : <p className="text-white/80 text-sm px-6 text-center">{camError ?? "Your camera is off."}</p>}
        </div>
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant={cameraOn ? "primary" : "outline"} size="sm" onClick={() => setCameraOn(!cameraOn)} aria-pressed={cameraOn}>
              {cameraOn ? "Camera on" : "Camera off"}
            </Button>
            <span className="inline-flex items-center px-3 py-2 rounded-md border border-line text-sm text-ink2">Microphone off when you join</span>
          </div>
          <ul className="text-sm text-ink2 space-y-1">
            <li>Your camera starts {cameraOn ? "on" : "off"} and your microphone starts off. You can change both at any time.</li>
            <li>This meeting isn't recorded.</li>
            <li>A moderator may be present to help keep everyone safe.</li>
            <li>If you're in crisis, use <strong>Get help now</strong> at the top of the page or the crisis button in the meeting.</li>
          </ul>
          {error && <p className="text-sm text-crisis">{error}</p>}
          <div className="flex gap-2">
            <Button onClick={onJoin} disabled={joining}>{joining ? "Connecting…" : "Join meeting"}</Button>
            <Button variant="outline" onClick={onBack} disabled={joining}>Back</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── In the meeting ─────────────────────────────────────────────────────────

function InMeeting({ space, meeting, engine, asModerator, onLeave }: {
  space: CoproSpace; meeting: CoproMeeting; engine: VideoEngine; asModerator: boolean;
  onLeave: (endForAll?: boolean) => void;
}) {
  const openCrisis = useCrisisPanel((s) => s.setOpen);
  const [people, setPeople] = React.useState<Participant[]>(engine.participants());
  const [speaker, setSpeaker] = React.useState<number | null>(null);
  const [sharer, setSharer] = React.useState<number | null>(null);
  // Notes open beside the video on wide screens. On phones and tablets they'd
  // cover the whole meeting, so there they wait for the Notes button.
  const [panel, setPanel] = React.useState<Panel>(() =>
    meeting.agenda_note_id && typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches ? "notes" : null);
  const [unread, setUnread] = React.useState(0);
  const panelRef = React.useRef<Panel>(panel);
  React.useEffect(() => { panelRef.current = panel; if (panel === "chat") setUnread(0); }, [panel]);
  // Chat is kept in our own database, not sent through the video service
  const { data: chat = [], isSuccess: chatLoaded } = useMeetingChat(meeting.id);
  const seenChat = React.useRef<Set<string> | null>(null);
  const [toasts, setToasts] = React.useState<{ id: number; text: string }[]>([]);
  const [conn, setConn] = React.useState<string>("connected");
  const [boState, setBoState] = React.useState<BreakoutState>(engine.breakouts.state());
  const [rooms, setRooms] = React.useState<BreakoutRoom[]>(engine.breakouts.rooms());
  const [myRoom, setMyRoom] = React.useState<{ id: string; name: string } | null>(engine.breakouts.current());
  const [countdown, setCountdown] = React.useState<number | null>(null);
  const [helpRequests, setHelpRequests] = React.useState<{ userId: number; name: string; roomId: string; roomName: string }[]>([]);
  const [sharing, setSharing] = React.useState(false);
  const shareRef = React.useRef<HTMLVideoElement & HTMLCanvasElement>(null);
  const me = people.find((p) => p.isMe) ?? engine.me();
  const isHost = engine.isHost();

  const toast = React.useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 8000);
  }, []);

  // New chat messages from others: count them and show a toast (not the
  // messages already there when you joined)
  React.useEffect(() => {
    if (!chatLoaded) return;
    if (!seenChat.current) { seenChat.current = new Set(chat.map((m) => m.id)); return; }
    for (const m of chat) {
      if (seenChat.current.has(m.id)) continue;
      seenChat.current.add(m.id);
      if (!m.mine && panelRef.current !== "chat") {
        setUnread((n) => n + 1);
        toast(`${m.from}: ${m.body.length > 80 ? m.body.slice(0, 80) + "…" : m.body}`);
      }
    }
  }, [chat, chatLoaded, toast]);

  React.useEffect(() => {
    const offs = [
      engine.on("participants", setPeople),
      engine.on("activeSpeaker", setSpeaker),
      engine.on("shareChange", setSharer),
      engine.on("connection", (s) => setConn(s)),
      engine.on("breakoutState", (s) => { setBoState(s); if (s !== "open") setCountdown(null); }),
      engine.on("breakoutRooms", setRooms),
      engine.on("breakoutCurrent", setMyRoom),
      engine.on("breakoutInvite", (r) => { setMyRoom(r); toast(`You've been moved to ${r.name}.`); }),
      engine.on("breakoutBroadcast", (m) => toast(`Message from the facilitator: ${m.text}`)),
      engine.on("breakoutCountdown", (s) => setCountdown(s)),
      engine.on("breakoutHelpRequest", (r) => { setHelpRequests((h) => [...h.filter((x) => x.userId !== r.userId), r]); toast(`${r.name} asked for help in ${r.roomName}.`); }),
      engine.on("breakoutHelpResponse", (r) => toast(r === "received" ? "The facilitator is on their way." : r === "busy" ? "The facilitator is busy and will come soon." : r === "already_here" ? "The facilitator is already in your room." : "The facilitator couldn't come right now.")),
    ];
    return () => offs.forEach((off) => off());
  }, [engine, toast]);

  // When everyone's sent back to the main meeting, clear our room
  React.useEffect(() => { if (boState === "closed" || boState === "not_started") setMyRoom(null); }, [boState]);

  async function toggleShare() {
    try {
      if (sharing) { await engine.stopScreenShare(); setSharing(false); return; }
      if (shareRef.current) { await engine.startScreenShare(shareRef.current); setSharing(true); }
    } catch { toast("Screen sharing didn't start. Your browser may have blocked it."); }
  }

  const tiles = people;
  const ended = conn === "closed";

  return (
    <div className="-mx-4 sm:mx-0">
      {/* Notices */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 sm:px-0 text-xs text-ink3">
        <strong className="text-ink text-sm">{meeting.title}</strong>
        {myRoom && <span className="text-terracotta">You're in {myRoom.name}</span>}
        {countdown != null && countdown > 0 && <span>Breakout rooms close in {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, "0")}</span>}
        <span>Not recorded</span>
        <span>A moderator may be present</span>
        {asModerator && <span className="text-ochre">You've joined as a moderator</span>}
        {conn === "reconnecting" && <span className="text-ochre">Reconnecting…</span>}
        {ended && <span className="text-crisis">The meeting has ended</span>}
      </div>

      <div className={cn("mt-3 grid gap-3", panel ? "lg:grid-cols-[1fr_380px]" : "")}>
        <div>
          {sharer != null && <ShareView engine={engine} sharerId={sharer} />}
          <div className={cn("grid gap-2", tiles.length <= 1 ? "grid-cols-1" : tiles.length <= 4 ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3")}>
            {tiles.map((p) => <Tile key={p.id} engine={engine} p={p} speaking={speaker === p.id} />)}
          </div>
          {/* Element the SDK draws our own screen share into (hidden preview) */}
          {engine.screenShareNeedsVideoElement()
            ? <video ref={shareRef as any} className={cn("mt-2 w-48 rounded-md border border-line", !sharing && "hidden")} muted playsInline />
            : <canvas ref={shareRef as any} className={cn("mt-2 w-48 rounded-md border border-line", !sharing && "hidden")} />}
        </div>

        {panel && (
          <aside className="fixed inset-0 z-40 bg-parchment p-4 overflow-y-auto lg:static lg:z-auto lg:bg-transparent lg:p-0 lg:max-h-[75vh]">
            <div className="flex items-center justify-between mb-2 lg:hidden">
              <strong className="capitalize">{panel}</strong>
              <span className="flex items-center gap-3">
                {/* This sheet covers the whole screen on phones, so the crisis button comes with it */}
                <Button size="sm" variant="danger" onClick={() => openCrisis(true)}>Crisis help</Button>
                <button onClick={() => setPanel(null)} className="text-sm text-terracotta">Close</button>
              </span>
            </div>
            {panel === "notes" && <NotesPanel space={space} meeting={meeting} />}
            {panel === "chat" && <ChatPanel meetingId={meeting.id} messages={chat} />}
            {panel === "people" && <PeoplePanel engine={engine} people={people} isHost={isHost} />}
            {panel === "actions" && (
              <ActionItems space={space} meetings={[meeting]} meetingId={meeting.id}
                canWrite={(space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at} />
            )}
            {panel === "breakouts" && (
              <BreakoutsPanel engine={engine} people={people} isHost={isHost} state={boState} rooms={rooms}
                myRoom={myRoom} helpRequests={helpRequests} onHelped={(id) => setHelpRequests((h) => h.filter((x) => x.userId !== id))} toast={toast} />
            )}
          </aside>
        )}
      </div>

      {/* Controls */}
      {/* Phones: Crisis help pinned on the left and Leave pinned on the right, so
          both are always in view; the other controls scroll sideways between
          them (three wrapped rows covered the video), with arrows and a fade
          on the side that has more (ScrollRow). Wider screens: everything wrapped and centred. */}
      <div className="sticky bottom-16 lg:bottom-2 z-30 mt-3 surface px-2 sm:px-3 py-2 flex items-center gap-2 shadow-soft">
        <Button size="sm" variant="danger" className="shrink-0" onClick={() => openCrisis(true)}>Crisis help</Button>
        <ScrollRow label="meeting controls" className="flex-1 min-w-0">
        <div className="flex w-max sm:w-auto flex-nowrap sm:flex-wrap items-center gap-2 sm:justify-center [&>*]:shrink-0">
        <Button size="sm" variant={me?.muted ? "outline" : "primary"} onClick={() => (me?.muted ? engine.unmute() : engine.mute()).catch(() => toast("We couldn't use your microphone."))}>
          {me?.muted ? "Unmute" : "Mute"}
        </Button>
        <Button size="sm" variant={me?.videoOn ? "primary" : "outline"} onClick={() => (me?.videoOn ? engine.stopCamera() : engine.startCamera()).catch(() => toast("We couldn't use your camera."))}>
          {me?.videoOn ? "Camera off" : "Camera on"}
        </Button>
        <Button size="sm" variant={sharing ? "primary" : "outline"} className="hidden sm:inline-flex" onClick={toggleShare}>{sharing ? "Stop sharing" : "Share screen"}</Button>
        {(["notes", "chat", "people", "actions"] as Panel[]).map((p) => (
          <Button key={p!} size="sm" variant={panel === p ? "primary" : "outline"} onClick={() => setPanel(panel === p ? null : p)} className="capitalize">
            {p === "actions" ? "Actions" : p}
            {p === "chat" && unread > 0 && (
              <span className="ml-1.5 rounded-full bg-terracotta text-white text-[11px] leading-none px-1.5 py-0.5" aria-label={`${unread} unread`}>{unread > 9 ? "9+" : unread}</span>
            )}
          </Button>
        ))}
        {(isHost || myRoom) && engine.breakouts.supported() && (
          <Button size="sm" variant={panel === "breakouts" ? "primary" : "outline"} onClick={() => setPanel(panel === "breakouts" ? null : "breakouts")}>
            Breakout rooms
          </Button>
        )}
        {myRoom && !isHost && <Button size="sm" variant="outline" onClick={() => engine.breakouts.askForHelp().then(() => toast("Asked the facilitator for help.")).catch(() => toast("Couldn't ask for help just now."))}>Ask for help</Button>}
        {engine.breakouts.canManage() && <Button size="sm" variant="outline" onClick={() => { if (confirm("End the meeting for everyone?")) onLeave(true); }}>End for all</Button>}
        </div>
        </ScrollRow>
        <Button size="sm" variant="outline" className="shrink-0 border-crisis text-crisis" onClick={() => onLeave(false)}>Leave</Button>
      </div>

      {/* Toasts */}
      <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-50 space-y-2 w-[min(92vw,420px)]" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="surface shadow-soft px-4 py-2.5 text-sm">{t.text}</div>)}
      </div>
    </div>
  );
}

function Tile({ engine, p, speaking }: { engine: VideoEngine; p: Participant; speaking: boolean }) {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!p.videoOn || !ref.current) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    engine.attachVideo(p.id, ref.current).then((c) => { if (cancelled) c(); else cleanup = c; }).catch(() => undefined);
    return () => { cancelled = true; cleanup?.(); };
  }, [engine, p.id, p.videoOn]);

  return (
    <div className={cn("relative aspect-video rounded-lg overflow-hidden bg-[#1c1612]", speaking && "ring-2 ring-terracotta")}>
      {React.createElement("video-player-container", { ref, className: "absolute inset-0 block w-full h-full copro-video" })}
      {!p.videoOn && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="h-14 w-14 rounded-full bg-white/15 text-white flex items-center justify-center font-display text-xl">
            {p.name.slice(0, 2).toUpperCase()}
          </span>
        </div>
      )}
      <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 text-white text-xs px-1.5 py-0.5">
        {p.name}{p.isMe ? " (you)" : ""}{p.muted ? " · muted" : ""}
      </span>
    </div>
  );
}

function ShareView({ engine, sharerId }: { engine: VideoEngine; sharerId: number }) {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!ref.current) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    engine.attachShare(sharerId, ref.current).then((c) => { if (cancelled) c(); else cleanup = c; }).catch(() => undefined);
    return () => { cancelled = true; cleanup?.(); };
  }, [engine, sharerId]);
  return (
    <div className="mb-3 aspect-video rounded-lg overflow-hidden bg-[#1c1612]">
      {React.createElement("video-player-container", { ref, className: "block w-full h-full copro-video" })}
    </div>
  );
}

function NotesPanel({ space, meeting }: { space: CoproSpace; meeting: CoproMeeting }) {
  const createNote = useCreateCoproNote();
  const update = useUpdateMeeting();
  const [noteId, setNoteId] = React.useState<string | null>(meeting.agenda_note_id);
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  if (!noteId) {
    return canWrite ? (
      <div className="surface p-4 text-sm space-y-2">
        <p>This meeting doesn't have a notes page yet.</p>
        <Button size="sm" onClick={async () => {
          const id = await createNote.mutateAsync({ spaceId: space.id, title: `${meeting.title}: notes` });
          await update.mutateAsync({ id: meeting.id, patch: { agenda_note_id: id } }).catch(() => undefined);
          setNoteId(id);
        }}>Start meeting notes</Button>
      </div>
    ) : <p className="text-sm text-ink3">No notes for this meeting.</p>;
  }
  return <NoteEditor space={space} noteId={noteId} />;
}

function ChatPanel({ meetingId, messages }: { meetingId: string; messages: MeetingMessage[] }) {
  const [text, setText] = React.useState("");
  const send = useSendMeetingMessage(meetingId);
  const endRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  const submit = () => {
    const body = text.trim();
    if (!body) return;
    send.mutate(body, { onSuccess: () => setText("") });
  };
  return (
    <div className="surface p-3 flex flex-col h-[60vh] lg:h-[70vh]">
      <p className="text-xs text-ink3 pb-2 border-b border-line">
        Everyone in this meeting can read the chat, including people in breakout rooms.
      </p>
      <div className="flex-1 overflow-y-auto space-y-2 text-sm pt-2">
        {messages.length === 0 && <p className="text-ink3">No messages yet.</p>}
        {messages.map((m) => (
          <p key={m.id}>
            <strong>{m.mine ? "You" : m.from}:</strong> {m.body}
          </p>
        ))}
        <div ref={endRef} />
      </div>
      {send.error && <p className="text-xs text-crisis mt-1">Couldn't send that. Please try again.</p>}
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message everyone" maxLength={1000} />
        <Button size="sm" type="submit" disabled={!text.trim() || send.isPending}>Send</Button>
      </form>
    </div>
  );
}

function PeoplePanel({ engine, people, isHost }: { engine: VideoEngine; people: Participant[]; isHost: boolean }) {
  return (
    <ul className="surface divide-y divide-line">
      {people.map((p) => (
        <li key={p.id} className="px-3 py-2 flex items-center justify-between gap-2 text-sm">
          <span>{p.name}{p.isMe ? " (you)" : ""}{p.isMainHost ? " · host" : p.isHost ? " · co-host" : ""}{p.muted ? " · muted" : ""}</span>
          {isHost && !p.isMe && !p.isMainHost && (
            <span className="flex gap-2">
              {engine.breakouts.canManage() && (
                <button className="text-xs text-ink3 hover:underline" onClick={() => {
                  if (confirm(`Make ${p.name} the host? They'll run breakout rooms and can end the meeting. You'll become a co-host.`)) engine.makeHost(p.id).catch(() => undefined);
                }}>Make host</button>
              )}
              {!p.muted && <button className="text-xs text-terracotta hover:underline" onClick={() => engine.muteParticipant(p.id)}>Mute</button>}
              <button className="text-xs text-ink3 hover:text-crisis" onClick={() => { if (confirm(`Remove ${p.name} from the meeting?`)) engine.removeParticipant(p.id); }}>Remove</button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function BreakoutsPanel({ engine, people, isHost, state, rooms, myRoom, helpRequests, onHelped, toast }: {
  engine: VideoEngine; people: Participant[]; isHost: boolean; state: BreakoutState; rooms: BreakoutRoom[];
  myRoom: { id: string; name: string } | null;
  helpRequests: { userId: number; name: string; roomId: string; roomName: string }[];
  onHelped: (userId: number) => void; toast: (t: string) => void;
}) {
  const [count, setCount] = React.useState(Math.max(2, Math.min(10, Math.ceil(people.length / 3))));
  const [assign, setAssign] = React.useState<"auto" | "manual">("auto");
  const [minutes, setMinutes] = React.useState("15");
  const [message, setMessage] = React.useState("");
  const run = (fn: () => Promise<unknown>, fail: string) => fn().catch(() => toast(fail));

  if (!engine.breakouts.canManage()) {
    const host = people.find((p) => p.isMainHost);
    return (
      <div className="surface p-4 text-sm space-y-2">
        <p>{myRoom ? `You're in ${myRoom.name}.` : "You're in the main meeting."}</p>
        {isHost && (
          <p className="text-ink3">
            Only the host can run breakout rooms{host ? `, and ${host.name} is the host` : ""}.
            {host ? " They can make you host from People." : ""}
          </p>
        )}
        {myRoom && <Button size="sm" variant="outline" onClick={() => run(() => engine.breakouts.leave(), "Couldn't go back right now.")}>Back to main meeting</Button>}
      </div>
    );
  }

  const roomOf = (id: number) => rooms.find((r) => r.participants.some((p) => p.id === id))?.id ?? "";
  const isOpen = state === "open";
  // Everyone, with a room picker that can be changed at any time
  const whoGoesWhere = rooms.length > 0 && state !== "closing" && (
    <div className="space-y-1.5">
      <p className="eyebrow">{isOpen ? "Move someone" : "Who goes where"}</p>
      {people.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-2">
          <span className="truncate">{p.name}{p.isMe ? " (you)" : ""}</span>
          <Select aria-label={`Room for ${p.name}`} className="max-w-[11rem]" value={roomOf(p.id)}
            onChange={(e) => run(() => engine.breakouts.assign(p.id, e.target.value), p.isMe ? "Couldn't join that room." : "Couldn't move them.")}>
            <option value="">Main meeting</option>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </div>
      ))}
    </div>
  );

  return (
    <div className="surface p-4 space-y-4 text-sm">
      {helpRequests.length > 0 && (
        <div className="rounded-md border border-ochre bg-[color-mix(in_srgb,var(--ct-ochre)_10%,transparent)] p-3 space-y-2">
          <p className="font-medium">Asking for help</p>
          {helpRequests.map((h) => (
            <div key={h.userId} className="flex items-center justify-between gap-2">
              <span>{h.name} in {h.roomName}</span>
              <Button size="sm" onClick={() => run(async () => { await engine.breakouts.join(h.roomId); onHelped(h.userId); }, "Couldn't join that room.")}>Go to room</Button>
            </div>
          ))}
        </div>
      )}

      {state === "not_started" || state === "closed" ? (
        rooms.length === 0 ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1"><span className="eyebrow block">Rooms</span>
                <Input type="number" min={2} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 2)))} />
              </label>
              <label className="space-y-1"><span className="eyebrow block">Assign</span>
                <Select value={assign} onChange={(e) => setAssign(e.target.value as any)}>
                  <option value="auto">Automatically</option>
                  <option value="manual">I'll choose</option>
                </Select>
              </label>
            </div>
            <Button size="sm" onClick={() => run(() => engine.breakouts.create(count, assign), "Couldn't create the rooms.")}>Create rooms</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {rooms.map((r) => (
              <div key={r.id}>
                <RoomName name={r.name} onRename={(n) => run(() => engine.breakouts.rename(r.id, n), "Couldn't rename the room.")} />
                <p className="text-ink3">{r.participants.map((p) => p.name).join(", ") || "Nobody yet"}</p>
              </div>
            ))}
            <p className="text-xs text-ink3">You can rename rooms until you open them.</p>
            {whoGoesWhere}
            <label className="block space-y-1"><span className="eyebrow block">Timer (minutes, optional)</span>
              <Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} />
            </label>
            <Button size="sm" onClick={() => run(() => engine.breakouts.open({ minutes: minutes ? Number(minutes) : undefined }), "Couldn't open the rooms.")}>Open rooms</Button>
          </div>
        )
      ) : (
        <div className="space-y-3">
          <p className="font-medium">{state === "closing" ? "Rooms are closing…" : "Rooms are open"}</p>
          {rooms.map((r) => (
            <div key={r.id} className="flex items-start justify-between gap-2">
              <span><span className="font-medium">{r.name}</span><span className="block text-ink3">{r.participants.map((p) => p.name).join(", ") || "Empty"}</span></span>
              {myRoom?.id !== r.id && <Button size="sm" variant="outline" onClick={() => run(() => engine.breakouts.join(r.id), "Couldn't join that room.")}>Visit</Button>}
            </div>
          ))}
          {myRoom && <Button size="sm" variant="outline" onClick={() => run(() => engine.breakouts.leave(), "Couldn't go back.")}>Back to main meeting</Button>}
          {whoGoesWhere}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (message.trim()) { run(() => engine.breakouts.broadcast(message.trim()), "Couldn't send the message."); setMessage(""); } }}>
            <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message all rooms" maxLength={500} />
            <Button size="sm" type="submit" disabled={!message.trim()}>Send</Button>
          </form>
          <Button size="sm" variant="outline" onClick={() => run(() => engine.breakouts.closeAll(), "Couldn't close the rooms.")}>Bring everyone back</Button>
        </div>
      )}
    </div>
  );
}

function RoomName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [value, setValue] = React.useState(name);
  React.useEffect(() => setValue(name), [name]);
  const save = () => { if (value.trim() && value.trim() !== name) onRename(value.trim()); else setValue(name); };
  return (
    <Input aria-label={`Rename ${name}`} value={value} maxLength={60} className="font-medium"
      onChange={(e) => setValue(e.target.value)} onBlur={save}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
  );
}
