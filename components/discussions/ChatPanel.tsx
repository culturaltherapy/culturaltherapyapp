"use client";
// Instant-messaging style view used by Discussions: threads' replies and the
// live chat rooms. Messages arrive live (see lib/realtime.ts); the newest are
// at the bottom; Enter sends, Shift+Enter adds a new line.

import * as React from "react";
import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { ReportButton } from "@/components/moderation/ReportButton";
import { cn, timeAgo } from "@/lib/utils";

export type ChatItem = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  author: { id?: string; alias: string | null; avatar_url: string | null } | null;
};

export function ChatPanel({
  messages,
  me,
  onSend,
  sending,
  placeholder = "Write a message…",
  emptyText = "No messages yet. Say something kind.",
  reportKind = "comment",
  className,
}: {
  messages: ChatItem[];
  me: string | null;
  onSend: (body: string) => Promise<void>;
  sending?: boolean;
  placeholder?: string;
  emptyText?: string;
  reportKind?: "comment" | "thread";
  className?: string;
}) {
  const listRef = React.useRef<HTMLUListElement>(null);
  const atBottomRef = React.useRef(true);
  const [unseen, setUnseen] = React.useState(0);
  const [draft, setDraft] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const lastCount = React.useRef(messages.length);

  const scrollToBottom = React.useCallback((smooth = true) => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setUnseen(0);
  }, []);

  // Start at the newest message
  React.useEffect(() => { scrollToBottom(false); }, [scrollToBottom]);

  // New messages: follow along if you're at the bottom, otherwise show a pill
  React.useEffect(() => {
    const added = messages.length - lastCount.current;
    lastCount.current = messages.length;
    if (added <= 0) return;
    const mineLast = messages[messages.length - 1]?.author_id === me;
    if (atBottomRef.current || mineLast) scrollToBottom();
    else setUnseen((n) => n + added);
  }, [messages, me, scrollToBottom]);

  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottomRef.current) setUnseen(0);
  }

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setErr(null);
    setDraft("");
    try {
      await onSend(body);
    } catch (e: any) {
      setDraft(body); // keep it so they can try again
      setErr(e?.message ?? "Couldn't send. Please try again.");
    }
  }

  return (
    <div className={cn("surface flex flex-col h-[calc(100dvh-235px)] lg:h-[65dvh] min-h-[300px] max-h-[760px] relative", className)}>
      <ul ref={listRef} onScroll={onScroll} className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 space-y-1">
        {messages.length === 0 && <li className="text-center text-ink3 text-sm py-10">{emptyText}</li>}
        {messages.map((m, i) => {
          const mine = !!me && m.author_id === me;
          const prev = messages[i - 1];
          // Group consecutive messages from the same person within 5 minutes
          const grouped = !!prev && prev.author_id === m.author_id
            && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
          const name = m.author?.alias ?? "Member";
          const authorId = m.author?.id ?? m.author_id;
          return (
            <li key={m.id} className={cn("flex gap-2 group", mine ? "justify-end" : "justify-start", !grouped && "pt-2")}>
              {!mine && (
                <div className="w-8 shrink-0">
                  {!grouped && (
                    <Link href={`/profile/${authorId}`} aria-label={name}>
                      <Avatar name={name} src={m.author?.avatar_url} size={32} />
                    </Link>
                  )}
                </div>
              )}
              <div className={cn("max-w-[80%] min-w-0", mine && "items-end flex flex-col")}>
                {!grouped && !mine && (
                  <Link href={`/profile/${authorId}`} className="text-xs text-ink3 hover:text-ink ml-1">{name}</Link>
                )}
                <div className="flex items-center gap-1">
                <div
                  className={cn(
                    "rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed whitespace-pre-wrap break-words",
                    mine ? "bg-ink text-bone rounded-br-md" : "bg-bone text-ink border border-line rounded-bl-md"
                  )}
                >
                  {m.body}
                  <div className={cn("mt-0.5 text-[10px]", mine ? "text-bone/60" : "text-ink3")}>{timeAgo(m.created_at)}</div>
                </div>
                {!mine && me && (
                  <ReportButton
                    targetKind={reportKind}
                    targetTable="discussion_posts"
                    targetId={m.id}
                    targetLabel="this message"
                    variant="icon"
                    className="shrink-0 opacity-60"
                  />
                )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {unseen > 0 && (
        <button
          type="button"
          onClick={() => scrollToBottom()}
          className="absolute left-1/2 -translate-x-1/2 bottom-20 rounded-pill bg-terracotta text-bone text-xs px-3 py-1.5 shadow-soft inline-flex items-center gap-1"
        >
          {unseen} new {unseen === 1 ? "message" : "messages"} <Icon name="chevronDown" size={12} />
        </button>
      )}

      {me ? (
        <div className="border-t border-line p-3">
          {err && <p className="mb-2 text-sm text-crisis">{err}</p>}
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
              }}
              placeholder={placeholder}
              rows={1}
              maxLength={5000}
              enterKeyHint="send"
              aria-label="Message"
              className="flex-1 bg-parchment/60 rounded-xl border border-line px-3 py-2 outline-none text-[15px] resize-none max-h-40 focus:border-ink3"
            />
            <Button size="sm" onClick={send} disabled={sending || !draft.trim()}>Send</Button>
          </div>
        </div>
      ) : (
        <p className="border-t border-line p-3 text-sm text-ink3 text-center">Sign in to join the conversation.</p>
      )}
    </div>
  );
}
