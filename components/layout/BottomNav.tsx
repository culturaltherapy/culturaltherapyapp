"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { useNavItems, isActive } from "./navItems";
import { MoreSheet } from "./MoreMenu";

// Phones and tablets: five main items plus "More" (Co-produce, Connections,
// Moderation…), so the bar never gets crowded as features are added.
export function BottomNav() {
  const pathname = usePathname();
  const { main, more } = useNavItems();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const moreActive = more.some((it) => isActive(pathname, it.href));

  React.useEffect(() => { setMoreOpen(false); }, [pathname]);

  const cell = "flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] max-[359px]:text-[10px] max-[359px]:tracking-tighter tracking-tight w-full";

  return (
    <>
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-parchment/95 backdrop-blur"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${main.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}>
          {main.map((it) => {
            const active = isActive(pathname, it.href);
            return (
              <li key={it.href}>
                <Link href={it.href} aria-current={active ? "page" : undefined} className={cn(cell, active ? "text-terracotta" : "text-ink3")}>
                  <Icon name={it.icon} size={20} strokeWidth={active ? 2 : 1.6} />
                  <span className="truncate max-w-full px-0.5">{it.short ?? it.label}</span>
                </Link>
              </li>
            );
          })}
          {more.length > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-haspopup="dialog"
                className={cn(cell, moreActive ? "text-terracotta" : "text-ink3")}
              >
                <Icon name="more" size={20} strokeWidth={moreActive ? 2 : 1.6} />
                <span>More</span>
              </button>
            </li>
          )}
        </ul>
      </nav>
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} items={more} />
    </>
  );
}
