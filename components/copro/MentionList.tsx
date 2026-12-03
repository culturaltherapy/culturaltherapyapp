"use client";
// The little list that appears when you type @ in a note.

import * as React from "react";
import { cn } from "@/lib/utils";
import { ITEM_TYPE_LABEL, type CoproItemRef } from "@/lib/hooks/useCoproKnowledge";

export type MentionListHandle = { onKeyDown: (e: KeyboardEvent) => boolean };

export const MentionList = React.forwardRef<MentionListHandle, {
  items: CoproItemRef[];
  command: (attrs: { id: string; label: string }) => void;
}>(function MentionList({ items, command }, ref) {
  const [selected, setSelected] = React.useState(0);
  React.useEffect(() => setSelected(0), [items]);

  const choose = (i: number) => {
    const item = items[i];
    if (item) command({ id: `${item.type}:${item.id}`, label: item.title });
  };

  React.useImperativeHandle(ref, () => ({
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") { setSelected((s) => (s + 1) % Math.max(items.length, 1)); return true; }
      if (e.key === "ArrowUp") { setSelected((s) => (s - 1 + items.length) % Math.max(items.length, 1)); return true; }
      if (e.key === "Enter") { choose(selected); return true; }
      return false;
    },
  }));

  return (
    <div className="surface shadow-soft max-h-64 w-72 max-w-[85vw] overflow-y-auto py-1 text-sm" role="listbox">
      {items.length === 0 ? (
        <p className="px-3 py-2 text-ink3">Nothing matches. Link to documents, notes, discussions or decisions in this space.</p>
      ) : items.map((it, i) => (
        <button
          key={`${it.type}:${it.id}`}
          type="button"
          role="option"
          aria-selected={i === selected}
          onMouseDown={(e) => { e.preventDefault(); choose(i); }}
          className={cn("w-full text-left px-3 py-2 flex flex-col", i === selected ? "bg-ink/5" : "")}
        >
          <span className="truncate text-ink">{it.title}</span>
          <span className="text-xs text-ink3">{ITEM_TYPE_LABEL[it.type]}</span>
        </button>
      ))}
    </div>
  );
});
