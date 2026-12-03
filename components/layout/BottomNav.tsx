"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import { useActiveNetwork, NETWORK_HOME } from "@/lib/networks";
import { useCoproAvailable } from "@/components/copro/shared";
import { ACADEMY_VISIBLE } from "@/lib/features";

type Item = { href: string; label: string; icon: IconName };

const baseItems: Item[] = [
  { href: "/home",        label: "Home",     icon: "home" },
  { href: "/network",     label: "Network",  icon: "users" },
  { href: "/messages",    label: "Messages", icon: "message" },
  { href: "/tribes",      label: "Tribe",    icon: "shield" },
  { href: "/discussions", label: "Discuss",  icon: "message" },
];

const academyItem: Item = { href: "/academy", label: "Academy", icon: "book" };
const coproItem: Item = { href: "/coproduce", label: "Co-produce", icon: "users" };

export function BottomNav() {
  const pathname = usePathname();
  const isModerator = useIsModerator();
  const { network } = useActiveNetwork();

  const { available: coproAvailable } = useCoproAvailable(network);
  const lastItem = ACADEMY_VISIBLE ? academyItem : coproAvailable ? coproItem : null;
  const networkItems = [
    ...baseItems.map((it) => it.href === "/home" ? { ...it, href: NETWORK_HOME[network] } : it),
    ...(lastItem ? [lastItem] : []),
  ];
  const items: Item[] = isModerator
    ? [...networkItems, { href: "/admin/moderation", label: "Mod", icon: "shield" }]
    : networkItems;

  return (
    <nav
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-parchment/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((it) => {
          const active = pathname?.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] tracking-tight",
                  active ? "text-terracotta" : "text-ink3"
                )}
              >
                <Icon name={it.icon} size={20} strokeWidth={active ? 2 : 1.6} />
                <span>{it.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
