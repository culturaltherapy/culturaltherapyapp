"use client";
// One list of menu items for the top bar (desktop) and the bottom bar
// (phones). The main items are always visible; the rest go under "More",
// so the bars stay tidy as features are added.

import type { IconName } from "@/components/ui/Icon";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import { useActiveNetwork, NETWORK_HOME } from "@/lib/networks";
import { useCoproAvailable } from "@/components/copro/shared";
import { ACADEMY_VISIBLE } from "@/lib/features";

export type NavItem = {
  href: string;
  label: string;      // desktop label
  short?: string;     // phone label, when the desktop one is too long
  icon: IconName;
  desktopMain?: boolean; // in "More" on phones, but shown in the top bar on desktop
};

export function useNavItems(): { main: NavItem[]; more: NavItem[] } {
  const isModerator = useIsModerator();
  const { network } = useActiveNetwork();
  const { available: coproAvailable } = useCoproAvailable(network);

  const main: NavItem[] = [
    { href: NETWORK_HOME[network], label: "Home", icon: "home" },
    { href: "/profile", label: "My profile", short: "Profile", icon: "user" },
    { href: "/network", label: "Network", icon: "users" },
    { href: "/messages", label: "Messages", icon: "message" },
    { href: "/tribes", label: "My Tribe", short: "Tribe", icon: "shield" },
    { href: "/discussions", label: "Discussions", short: "Discuss", icon: "message" },
  ];

  const more: NavItem[] = [
    ...(coproAvailable ? [{ href: "/coproduce", label: "Co-produce", icon: "users" as IconName, desktopMain: true }] : []),
    ...(ACADEMY_VISIBLE ? [{ href: "/academy", label: "Academy", icon: "book" as IconName }] : []),
    { href: "/connections", label: "Connections", icon: "heart" },
    ...(isModerator ? [{ href: "/admin/moderation", label: "Moderation", icon: "shield" as IconName }] : []),
  ];

  return { main, more };
}

export function isActive(pathname: string | null, href: string) {
  // "My profile" covers your own profile and its edit page, not other
  // members' profiles (/profile/<id>).
  if (href === "/profile") return pathname === "/profile" || !!pathname?.startsWith("/profile/edit");
  return !!pathname && (pathname === href || pathname.startsWith(href + "/"));
}
