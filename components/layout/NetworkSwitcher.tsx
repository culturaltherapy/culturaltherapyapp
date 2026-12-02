"use client";
import * as React from "react";
import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useActiveNetwork, NETWORK_LABEL, NETWORK_HOME, type NetworkKind } from "@/lib/networks";

/** Lets members of both networks switch between them. Hidden for everyone else. */
export function NetworkSwitcher({ className }: { className?: string }) {
  const { network, networks, isDual, setNetwork } = useActiveNetwork();
  const router = useRouter();
  const pathname = usePathname();
  if (!isDual) return null;

  function choose(n: NetworkKind) {
    if (n === network) return;
    setNetwork(n);
    // Network homes are network-specific; other pages re-filter in place.
    if (pathname === "/home" || pathname?.startsWith("/carers")) router.push(NETWORK_HOME[n]);
  }

  return (
    <div role="radiogroup" aria-label="Network" className={cn("inline-flex shrink-0 rounded-pill border border-line p-0.5 bg-parchment", className)}>
      {networks.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === network}
          onClick={() => choose(n)}
          className={cn(
            "rounded-pill px-3 py-1 text-xs sm:text-sm whitespace-nowrap transition",
            n === network ? "bg-ink text-bone" : "text-ink2 hover:text-ink"
          )}
        >
          {NETWORK_LABEL[n]}
        </button>
      ))}
    </div>
  );
}
