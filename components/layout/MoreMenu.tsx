"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils";
import { isActive, type NavItem } from "./navItems";

/** Desktop: a "More" button in the top bar with a small dropdown (click, not hover). */
export function MoreDropdown({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const active = items.some((it) => isActive(pathname, it.href));

  React.useEffect(() => { setOpen(false); }, [pathname]);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  if (!items.length) return null;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "px-2.5 py-2 rounded-md text-[15px] whitespace-nowrap inline-flex items-center gap-1",
          active || open ? "text-ink font-medium" : "text-ink2 hover:text-ink hover:bg-ink/5"
        )}
      >
        More <Icon name="chevronDown" size={14} className={cn("transition", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-56 bg-bone border border-line shadow-soft rounded-xl z-40 py-1.5">
          {items.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-ink/5",
                isActive(pathname, it.href) ? "text-terracotta font-medium" : "text-ink"
              )}
            >
              <Icon name={it.icon} size={16} /> {it.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Phones: the "More" sheet opened from the bottom bar. */
export function MoreSheet({ open, onClose, items }: { open: boolean; onClose: () => void; items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <Modal open={open} onClose={onClose} title="More" size="sm">
      <ul className="-mx-2">
        {items.map((it) => (
          <li key={it.href}>
            <Link
              href={it.href}
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-3.5 text-[16px] hover:bg-ink/5",
                isActive(pathname, it.href) ? "text-terracotta font-medium" : "text-ink"
              )}
            >
              <Icon name={it.icon} size={20} /> {it.label}
              <Icon name="arrow" size={14} className="ml-auto text-ink3" />
            </Link>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
