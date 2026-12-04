"use client";
import { Icon } from "@/components/ui/Icon";

export const CRISIS_COUNTRIES = [
  { code: "GB", label: "United Kingdom" },
  { code: "US", label: "United States" },
  { code: "NG", label: "Nigeria" },
  { code: "GH", label: "Ghana" },
  { code: "CA", label: "Canada" },
];

export type Resource = { name: string; phone: string; url: string; hours: string };

/**
 * Tap-to-call for numbers; tap-to-text for "Text 85258" or "Text HOME to 741741".
 * ("?&body=" works on both iPhone and Android.)
 */
export function contactHref(phone: string) {
  const text = phone.match(/^Text\s+(?:(.+?)\s+to\s+)?([\d\s]+)$/i);
  if (text) {
    const [, keyword, number] = text;
    const to = number.replace(/\D/g, "");
    return keyword ? `sms:${to}?&body=${encodeURIComponent(keyword)}` : `sms:${to}`;
  }
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** A list of helplines with tap-to-call numbers. */
export function ResourceList({ items, empty }: { items: Resource[]; empty?: string }) {
  if (items.length === 0) {
    return empty ? <p className="text-sm text-ink3">{empty}</p> : null;
  }
  return (
    <ul className="divide-y divide-line border border-line rounded-lg overflow-hidden">
      {items.map((r) => (
        <li key={r.name} className="px-4 py-3 bg-bone/60">
          <div className="flex items-baseline justify-between gap-3">
            <strong className="text-ink">{r.name}</strong>
            <span className="text-xs text-ink3">{r.hours}</span>
          </div>
          <div className="mt-1 flex items-center gap-3">
            <a
              href={contactHref(r.phone)}
              className="text-terracotta font-medium"
            >
              {r.phone}
            </a>
            {r.url && r.url !== "#" && (
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-ink3 hover:underline inline-flex items-center gap-1"
              >
                Visit site <Icon name="arrow" size={12} />
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
