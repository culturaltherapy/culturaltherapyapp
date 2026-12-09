"use client";
// A moderator's voice or video call with a member, on our own screen. It
// uses the same video layer (VideoEngine, Zoom today) as co-production
// meetings: no third-party pages or branding, no recording.

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { createVideoEngine, type VideoEngine, type Participant } from "@/lib/copro/video";
import { getCallTicket, useCallStatus, useUpdateCallStatus, type ModCall } from "@/lib/hooks/useModCalls";
import { useCrisisPanel } from "@/lib/stores/crisis";

type Phase = "connecting" | "in" | "ended" | "error";

export function CallRoom({ call, isCaller, onClose }: { call: ModCall; isCaller: boolean; onClose: () => void }) {
  const updateStatus = useUpdateCallStatus();
  const openCrisis = useCrisisPanel((s) => s.setOpen);
  const { data: status } = useCallStatus(call.id);
  const [phase, setPhase] = React.useState<Phase>("connecting");
  const [message, setMessage] = React.useState<string | null>(null);
  const [engine, setEngine] = React.useState<VideoEngine | null>(null);
  const [people, setPeople] = React.useState<Participant[]>([]);
  const engineRef = React.useRef<VideoEngine | null>(null);
  const hadOther = React.useRef(false);

  const finish = React.useCallback(async (text: string, markEnded: boolean) => {
    const e = engineRef.current;
    engineRef.current = null;
    setEngine(null);
    setPhase("ended");
    setMessage(text);
    if (markEnded) updateStatus.mutate({ callId: call.id, status: "ended" });
    try { await e?.leave(isCaller); } catch { /* already gone */ }
    e?.destroy();
  }, [call.id, isCaller, updateStatus]);

  // Join as soon as the screen opens
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ticket = await getCallTicket(call.id);
        const e = await createVideoEngine(ticket.engine);
        await e.join({
          token: ticket.token, topic: ticket.topic, userName: ticket.userName,
          cameraOn: call.kind === "video", micOn: true,
        });
        if (cancelled) { await e.leave(); e.destroy(); return; }
        engineRef.current = e;
        setEngine(e);
        setPeople(e.participants());
        setPhase("in");
      } catch (err: any) {
        if (cancelled) return;
        setMessage(err?.message ?? "We couldn't connect the call.");
        setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
      const e = engineRef.current;
      engineRef.current = null;
      if (e) { e.leave().catch(() => undefined).finally(() => e.destroy()); }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.id]);

  React.useEffect(() => {
    if (!engine) return;
    const offs = [
      engine.on("participants", (list) => {
        setPeople(list);
        const others = list.filter((p) => !p.isMe).length;
        if (others > 0) hadOther.current = true;
        else if (hadOther.current) finish("The call has ended.", true);
      }),
      engine.on("connection", (s) => { if (s === "closed" || s === "failed") finish("The call has ended.", false); }),
    ];
    return () => offs.forEach((off) => off());
  }, [engine, finish]);

  // The caller hears if the member declines or doesn't answer
  React.useEffect(() => {
    if (phase === "ended") return;
    if (status === "declined") finish("They declined the call.", false);
    else if (status === "missed") finish("They didn't answer.", false);
    else if (status === "ended" && hadOther.current) finish("The call has ended.", false);
  }, [status, phase, finish]);

  const me = people.find((p) => p.isMe) ?? null;
  const others = people.filter((p) => !p.isMe);
  const otherName = isCaller ? "the member" : (call.initiator?.alias ?? "the moderator");

  return (
    <div className="fixed inset-0 z-[45] bg-ink text-bone flex flex-col">
      <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
        <p className="text-sm inline-flex items-center gap-2 min-w-0">
          <Icon name="shield" size={16} />
          <span className="truncate">{call.kind === "video" ? "Video call" : "Voice call"} with a moderator · not recorded</span>
        </p>
        <Button size="sm" variant="danger" className="shrink-0" onClick={() => openCrisis(true)}>Crisis help</Button>
      </header>

      <div className="flex-1 min-h-0 p-3 sm:p-6 flex items-center justify-center">
        {phase === "connecting" && <p className="text-sm opacity-80">Connecting…</p>}
        {(phase === "ended" || phase === "error") && (
          <div className="text-center">
            <p className="font-display text-2xl">{message}</p>
            <Button className="mt-5" onClick={onClose}>Close</Button>
          </div>
        )}
        {phase === "in" && engine && (
          others.length === 0 ? (
            <p className="text-sm opacity-80 text-center">Waiting for {otherName} to join…</p>
          ) : (
            <div className="w-full max-w-4xl grid gap-3">
              {others.map((p) => <CallTile key={p.id} engine={engine} p={p} large />)}
            </div>
          )
        )}
      </div>

      {phase === "in" && engine && me && (
        <div className="absolute right-3 bottom-24 w-28 sm:w-44">
          <CallTile engine={engine} p={me} />
        </div>
      )}

      {phase === "in" && engine && (
        <div className="px-4 py-3 border-t border-white/10 flex items-center justify-center gap-2">
          <Button size="sm" variant={me?.muted ? "outline" : "primary"} onClick={() => (me?.muted ? engine.unmute() : engine.mute()).catch(() => undefined)}>
            {me?.muted ? "Unmute" : "Mute"}
          </Button>
          <Button size="sm" variant={me?.videoOn ? "primary" : "outline"} onClick={() => (me?.videoOn ? engine.stopCamera() : engine.startCamera()).catch(() => undefined)}>
            {me?.videoOn ? "Camera off" : "Camera on"}
          </Button>
          <Button size="sm" variant="danger" onClick={() => finish("You left the call.", true)}>Hang up</Button>
        </div>
      )}
    </div>
  );
}

function CallTile({ engine, p, large }: { engine: VideoEngine; p: Participant; large?: boolean }) {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!p.videoOn || !ref.current) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    engine.attachVideo(p.id, ref.current).then((c) => { if (cancelled) c(); else cleanup = c; }).catch(() => undefined);
    return () => { cancelled = true; cleanup?.(); };
  }, [engine, p.id, p.videoOn]);

  return (
    <div className={cn("relative aspect-video rounded-lg overflow-hidden bg-[#1c1612]", large && "max-h-[70dvh]")}>
      {React.createElement("video-player-container", { ref, className: "absolute inset-0 block w-full h-full copro-video" })}
      {!p.videoOn && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={cn("rounded-full bg-white/15 text-white flex items-center justify-center font-display", large ? "h-24 w-24 text-3xl" : "h-10 w-10 text-sm")}>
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
