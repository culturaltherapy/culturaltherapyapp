"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { useSendWave, useWaveWith, type WaveResult } from "@/lib/hooks/useWaves";

const MESSAGES: Record<WaveResult, string> = {
  sent: "Wave sent.",
  mutual: "You've waved at each other.",
  already_waved: "You've already waved recently.",
  daily_limit: "You've sent 20 waves today. Try again tomorrow.",
  connected: "You're already connected, or a request is waiting.",
  not_allowed: "You can't wave at this member.",
};

/**
 * Wave at a member you're not connected with (shown on their profile).
 * When you've waved at each other, it nudges you towards Connect, which is
 * the button above it.
 */
export function WaveAction({ otherId, me, firstName, acceptsWaves }: {
  otherId: string;
  me: string;
  firstName: string;
  acceptsWaves: boolean;
}) {
  const { data: state } = useWaveWith(otherId, me);
  const wave = useSendWave();
  const [note, setNote] = React.useState<string | null>(null);

  if (!state) return null;

  if (state.mutual) {
    return (
      <p className="text-xs text-terracotta self-end text-right">
        👋 You and {firstName} waved at each other. Connect to start talking.
      </p>
    );
  }

  const recentlyWaved = state.mineAt && Date.now() - new Date(state.mineAt).getTime() < 30 * 86400_000;
  const theyWaved = !!state.theirsAt;

  if (!acceptsWaves && !theyWaved) return null;

  return (
    <div className="flex flex-col items-end gap-1 self-end">
      {theyWaved && <p className="text-xs text-ink2">👋 {firstName} waved at you</p>}
      {recentlyWaved && !theyWaved ? (
        <span className="text-xs text-ink3">👋 Waved</span>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={wave.isPending}
          onClick={async () => {
            setNote(null);
            try { setNote(MESSAGES[await wave.mutateAsync(otherId)]); }
            catch { setNote("Couldn't send your wave. Please try again."); }
          }}
        >
          {wave.isPending ? "Waving…" : theyWaved ? "👋 Wave back" : `👋 Wave at ${firstName}`}
        </Button>
      )}
      {note && <p className="text-xs text-ink3" aria-live="polite">{note}</p>}
    </div>
  );
}
