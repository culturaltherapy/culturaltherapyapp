"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { PROMPT_MEDIA_LIMITS, formatDuration } from "@/lib/hooks/usePromptMedia";

/** The recording format this browser supports (Chrome/Android: WebM; iPhone: MP4). */
function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

/**
 * Records a voice note in the browser, up to 5 minutes. Recording stops by
 * itself at the limit. Nothing is uploaded here: onDone hands back the
 * recording so the prompt editor can save it with the rest of the answer.
 */
export function VoiceRecorder({ onDone, onCancel, hint = "Up to 5 minutes. You can listen back before saving.", startNow = false }: {
  onDone: (blob: Blob, durationS: number) => void;
  onCancel: () => void;
  hint?: string;
  /** Start recording as soon as it appears (the member already tapped a mic button) */
  startNow?: boolean;
}) {
  const [state, setState] = React.useState<"idle" | "recording" | "error">("idle");
  const [err, setErr] = React.useState<string | null>(null);
  const [elapsed, setElapsed] = React.useState(0);
  const recRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const startedRef = React.useRef(0);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = React.useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  React.useEffect(() => () => { recRef.current?.state === "recording" && recRef.current.stop(); cleanup(); }, [cleanup]);

  const started = React.useRef(false);
  React.useEffect(() => {
    if (startNow && !started.current) { started.current = true; start(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startNow]);

  async function start() {
    setErr(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setState("error"); setErr("This browser can't record. You can choose an audio file instead."); return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      rec.onstop = () => {
        const secs = (Date.now() - startedRef.current) / 1000;
        cleanup();
        const blob = new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" });
        setState("idle");
        if (blob.size > 0) onDone(blob, Math.min(secs, PROMPT_MEDIA_LIMITS.audioSeconds));
      };
      recRef.current = rec;
      startedRef.current = Date.now();
      setElapsed(0);
      rec.start(1000);
      setState("recording");
      timerRef.current = setInterval(() => {
        const s = (Date.now() - startedRef.current) / 1000;
        setElapsed(s);
        if (s >= PROMPT_MEDIA_LIMITS.audioSeconds && rec.state === "recording") rec.stop();
      }, 250);
    } catch {
      cleanup();
      setState("error");
      setErr("We couldn't use your microphone. Check that the browser is allowed to use it, or choose an audio file instead.");
    }
  }

  function stop() {
    if (recRef.current?.state === "recording") recRef.current.stop();
  }

  return (
    <div className="mt-2 rounded-md border border-line bg-bone p-3">
      {state === "recording" ? (
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-ink" aria-live="polite">
            <span className="h-2.5 w-2.5 rounded-full bg-crisis animate-pulse" aria-hidden />
            Recording · {formatDuration(elapsed)} of 5:00
          </p>
          <Button size="sm" onClick={stop}>Stop</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={start}><Icon name="mic" size={14} /> Start recording</Button>
          <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
          <p className="w-full text-xs text-ink3">{hint}</p>
        </div>
      )}
      {err && <p className="mt-2 text-sm text-crisis">{err}</p>}
    </div>
  );
}
