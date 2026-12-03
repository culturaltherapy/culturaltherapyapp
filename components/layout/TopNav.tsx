"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { me } from "@/lib/mock-data";
import { useSession } from "@/lib/hooks/useSession";
import { useIsModerator } from "@/lib/hooks/useIsModerator";
import { useUnreadCount } from "@/lib/hooks/useNotifications";
import { NotificationsPanel } from "@/components/notifications/NotificationsPanel";
import { UserMenu } from "@/components/layout/UserMenu";
import { NetworkSwitcher } from "@/components/layout/NetworkSwitcher";
import { useCoproAvailable } from "@/components/copro/shared";
import { ACADEMY_VISIBLE } from "@/lib/features";
import { useActiveNetwork, NETWORK_LABEL, NETWORK_HOME, type NetworkKind } from "@/lib/networks";

function navItemsFor(network: NetworkKind) {
  return [
    { href: NETWORK_HOME[network], label: "Home" },
    { href: "/network",     label: NETWORK_LABEL[network] },
    { href: "/connections", label: "Connections" },
    { href: "/messages",    label: "Messages" },
    { href: "/tribes",      label: "My Tribe" },
    { href: "/discussions", label: "Discussions" },
    ...(ACADEMY_VISIBLE ? [{ href: "/academy", label: "Academy" }] : []),
  ];
}

export function TopNav() {
  const pathname = usePathname();
  const { profile } = useSession();
  const alias = profile?.alias ?? me.alias;
  const avatarColor = (profile as any)?.avatar_color ?? me.avatarColor;
  const avatarUrl = (profile as any)?.avatar_url ?? null;
  const unread = useUnreadCount();
  const isModerator = useIsModerator();
  const [notifOpen, setNotifOpen] = React.useState(false);
  const { network, isDual } = useActiveNetwork();
  const { available: coproAvailable } = useCoproAvailable(network);
  const baseNavItems = coproAvailable
    ? [...navItemsFor(network), { href: "/coproduce", label: "Co-produce" }]
    : navItemsFor(network);

  // Moderators get an extra nav item linking straight to the queue
  const navItems = isModerator
    ? [...baseNavItems, { href: "/admin/moderation", label: "Moderation" }]
    : baseNavItems;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-parchment/85 backdrop-blur supports-[backdrop-filter]:bg-parchment/70">
      <div className="mx-auto flex max-w-shell items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href={NETWORK_HOME[network]} className="shrink-0" aria-label="Cultural Therapy home">
            {/* On phones, members of both networks get just the icon so the switcher fits */}
            <span className={isDual ? "sm:hidden" : "hidden"}><Logo size={26} withWordmark={false} /></span>
            <span className={isDual ? "hidden sm:inline-flex" : "inline-flex"}><Logo size={26} /></span>
          </Link>
          <NetworkSwitcher />
        </div>

        <nav className="hidden lg:flex items-center gap-1">
          {navItems.map((item) => {
            const active = pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "px-3 py-2 rounded-md text-[15px]",
                  active
                    ? "text-ink font-medium"
                    : "text-ink2 hover:text-ink hover:bg-ink/5"
                )}
              >
                {item.label}
                {active && (
                  <span className="block h-[2px] mt-1 bg-terracotta" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          <button className="hidden sm:inline-flex items-center gap-1.5 rounded-pill border border-terracotta text-terracotta px-3.5 py-1.5 text-sm font-medium hover:bg-terracotta hover:text-bone">
            <Icon name="shield" size={14} />
            Help now
          </button>

          {/* Notifications */}
          <div className="relative">
            <button
              aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
              onClick={() => setNotifOpen((v) => !v)}
              className="text-ink2 hover:text-ink p-1.5 relative"
            >
              <Icon name="bell" size={20} />
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-crisis text-bone text-[10px] font-mono font-bold flex items-center justify-center px-1">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
            <NotificationsPanel open={notifOpen} onClose={() => setNotifOpen(false)} />
          </div>

          <UserMenu alias={alias} avatarColor={avatarColor} avatarUrl={avatarUrl} />
        </div>
      </div>
    </header>
  );
}
