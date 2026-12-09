"use client";
// A row that scrolls sideways (room tabs, space sections, meeting controls)
// made obvious on phones, where people often don't realise there's more:
//  - the edge fades on whichever side has more, with a round arrow button
//    there that scrolls along (tap, not hover);
//  - when the row first appears it slides a little and back, to show it moves
//    (skipped for people who ask for reduced motion).
// When everything fits, it looks like a plain row: no arrows, no fade.
// Use this for any new sideways-scrolling menu.

import * as React from "react";
import { cn } from "@/lib/utils";

type Props = {
  children: React.ReactNode;
  /** Classes for the outer wrapper (position, width, borders). */
  className?: string;
  /** Classes for the scrolling area (padding etc.). */
  scrollClassName?: string;
  /** Accessible names for the arrow buttons, e.g. "rooms". */
  label?: string;
};

export function ScrollRow({ children, className, scrollClassName, label = "items" }: Props) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [left, setLeft] = React.useState(false);
  const [right, setRight] = React.useState(false);

  const update = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setLeft(el.scrollLeft > 4);
    setRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => { el.removeEventListener("scroll", update); ro.disconnect(); };
  }, [update]);

  // A small slide and back the first time there's more to see
  // (only the first time; the timers are cleared on unmount, not when the
  // slide itself changes which arrows show)
  const nudged = React.useRef(false);
  const timers = React.useRef<number[]>([]);
  React.useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || nudged.current || !right || left) return;
    nudged.current = true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const start = el.scrollLeft;
    timers.current.push(
      window.setTimeout(() => el.scrollTo({ left: start + 48, behavior: "smooth" }), 500),
      window.setTimeout(() => el.scrollTo({ left: start, behavior: "smooth" }), 1100),
    );
  }, [right, left]);

  function go(dir: 1 | -1) {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: "smooth" });
  }

  // Fade only the sides that have more
  const fade = 40;
  const mask = left || right
    ? `linear-gradient(to right, ${left ? "transparent 0, black " + fade + "px" : "black 0"}, ${right ? "black calc(100% - " + fade + "px), transparent 100%" : "black 100%"})`
    : undefined;

  const arrow = "absolute top-1/2 -translate-y-1/2 z-10 h-8 w-8 rounded-full bg-bone border border-line shadow-soft text-ink flex items-center justify-center";

  return (
    <div className={cn("relative", className)}>
      <div
        ref={ref}
        className={cn("overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", scrollClassName)}
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        {children}
      </div>
      {left && (
        <button type="button" aria-label={`Scroll back through ${label}`} onClick={() => go(-1)} className={cn(arrow, "left-0")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </button>
      )}
      {right && (
        <button type="button" aria-label={`See more ${label}`} onClick={() => go(1)} className={cn(arrow, "right-0")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      )}
    </div>
  );
}
