import * as React from "react";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/utils";

/**
 * Photos are uploaded at full camera size (often several MB). For pictures
 * stored in Supabase, ask Supabase for a small copy sized for the circle,
 * at twice the size for sharp screens.
 */
export function sizedImage(src: string, px: number): string {
  const marker = "/storage/v1/object/public/";
  if (!src.includes(marker)) return src;
  const w = Math.min(800, Math.max(64, Math.round(px * 2)));
  const [base, query] = src.split("?");
  const params = new URLSearchParams(query ?? "");
  params.set("width", String(w));
  params.set("height", String(w));
  params.set("resize", "cover");
  params.set("quality", "75");
  return `${base.replace(marker, "/storage/v1/render/image/public/")}?${params.toString()}`;
}

type Props = {
  name: string;
  color?: string;
  size?: number;
  src?: string | null;
  className?: string;
  /**
   * When true, render a small forest-green dot at the bottom-right of the
   * avatar to signal "active recently" presence. Set this via the
   * `useOnlineStatus(last_seen_at)` helper so the threshold stays consistent
   * across every call site.
   */
  online?: boolean | null;
};

export function Avatar({
  name,
  color = "var(--ct-rust)",
  size = 40,
  src,
  className,
  online,
}: Props) {
  const dim = `${size}px`;
  // Dot scales with avatar size so it stays proportional, with sensible
  // floor / ceiling so it's never invisible or cartoonish.
  const dotSize = Math.max(8, Math.min(16, Math.round(size * 0.22)));
  // The dot sits on top of an outer bone ring so it remains visible against
  // any background (light + dark surfaces alike).
  const ring = Math.max(2, Math.round(dotSize * 0.25));

  return (
    <div className={cn("relative inline-block", className)} style={{ width: dim, height: dim }}>
      <div
        className="inline-flex items-center justify-center font-medium text-bone select-none overflow-hidden h-full w-full"
        style={{
          borderRadius: "999px",
          background: color,
          fontSize: Math.max(11, Math.round(size * 0.38)),
        }}
        aria-label={name}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sizedImage(src, size)}
            alt={name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            // If a small copy can't be made, fall back to the original
            onError={(e) => { if (e.currentTarget.src !== src) e.currentTarget.src = src; }}
          />
        ) : (
          <span className="font-mono uppercase tracking-wider">{initials(name)}</span>
        )}
      </div>
      {online ? (
        <span
          className="absolute block bg-forest"
          style={{
            width: `${dotSize}px`,
            height: `${dotSize}px`,
            right: 0,
            bottom: 0,
            borderRadius: "999px",
            boxShadow: `0 0 0 ${ring}px var(--ct-bone, #faf5ec)`,
          }}
          aria-label={`${name} is active`}
          title="Active recently"
        />
      ) : null}
    </div>
  );
}
