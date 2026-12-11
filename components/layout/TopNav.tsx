"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/hooks/useSession";
import { useUnreadCount } from "@/lib/hooks/useNotifications";
import { NotificationsPanel } from "@/components/notifications/NotificationsPanel";
import { UserMenu } from "@/components/layout/UserMenu";
import { NetworkSwitcher } from "@/components/layout/NetworkSwitcher";
import { useActiveNetwork, NETWORK_HOME } from "@/lib/networks";
import { useCrisisPanel } from "@/lib/stores/crisis";
import { useNavItems, isActive } from "./navItems";
import { MoreDropdown } from "./MoreMenu";

export function TopNav() {
  const pathname = usePathname();
  const { profile } = useSession();
  // Never fall back to the example data's name: show nothing until the real username loads
  const alias = profile?.alias ?? "";
  const avatarColor = (profile as any)?.avatar_color ?? "var(--ct-rust)";
  const avatarUrl = (profile as any)?.avatar_url ?? null;
  const unread = useUnreadCount();
  const [notifOpen, setNotifOpen] = React.useState(false);
  const { network, isDual } = useActiveNetwork();
  const openCrisis = useCrisisPanel((s) => s.setOpen);
  // Main items in the bar; everything else (Connections, Moderation…) under "More"
  const { main, more } = useNavItems();
  const navItems = [...main, ...more.filter((it) => it.desktopMain)];
  const moreItems = more.filter((it) => !it.desktopMain);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-parchment/85 backdrop-blur supports-[backdrop-filter]:bg-parchment/70">
      <div className="mx-auto flex max-w-shell items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href={NETWORK_HOME[network]} className="shrink-0" aria-label="Cultural Therapy home">
            {/* Members of both networks get just the icon (wordmark on tablets, where the menu is at the bottom) so the switcher fits */}
            <span className={isDual ? "sm:hidden lg:inline-flex" : "hidden"}><Logo size={26} withWordmark={false} /></span>
            <span className={isDual ? "hidden sm:inline-flex lg:hidden" : "inline-flex"}><Logo size={26} /></span>
          </Link>
          <NetworkSwitcher />
        </div>

        <nav aria-label="Main" className="hidden lg:flex items-center gap-0.5 min-w-0">
          {navItems.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "px-2 py-2 rounded-md text-[14px] whitespace-nowrap",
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
          <MoreDropdown items={moreItems} />
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {/* The red crisis banner is always there; this extra button only shows when there's room */}
          <button
            type="button"
            onClick={() => openCrisis(true)}
            className="hidden sm:inline-flex lg:hidden xl:inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill border border-terracotta text-terracotta px-3.5 py-1.5 text-sm font-medium hover:bg-terracotta hover:text-bone"
          >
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
