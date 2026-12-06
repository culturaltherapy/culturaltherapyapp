"use client";

import * as React from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ReportButton } from "@/components/moderation/ReportButton";
import { timeAgo } from "@/lib/utils";
import { KnowledgePanel } from "@/components/copro/KnowledgePanel";
import { useSession } from "@/lib/hooks/useSession";
import {
  useCoproThreads, useCoproReplies, usePostCoproThread, usePostCoproReply, useDeleteCoproThread, useDeleteCoproReply,
  type CoproSpace, type CoproThread,
} from "@/lib/hooks/useCopro";

export function DiscussionsTab({ space, openItemId }: { space: CoproSpace; openItemId?: string | null }) {
  const { data: threads = [], isLoading } = useCoproThreads(space.id);
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  const [openId, setOpenId] = React.useState<string | null>(openItemId ?? null);
  React.useEffect(() => { if (openItemId) setOpenId(openItemId); }, [openItemId]);
  const open = threads.find((t) => t.id === openId) ?? null;

  if (open) return <ThreadView space={space} thread={open} canWrite={canWrite} onBack={() => setOpenId(null)} />;

  return (
    <div className="space-y-6">
      {canWrite ? <NewThread spaceId={space.id} /> : (
        <p className="text-sm text-ink3">
          {space.archived_at ? "This space is archived, so discussions are read-only." : "Observers can read discussions but can't post."}
        </p>
      )}
      {isLoading ? <p className="text-sm text-ink3">Loading…</p> : threads.length === 0 ? (
        <p className="text-sm text-ink3">No discussions yet.{canWrite ? " Start the first one above." : ""}</p>
      ) : (
        <ul className="surface divide-y divide-line">
          {threads.map((t) => (
            <li key={t.id}>
              <button onClick={() => setOpenId(t.id)} className="w-full text-left px-4 py-3 flex items-start gap-3">
                <Avatar name={t.alias} src={t.avatar_url} size={36} />
                <span className="flex-1 min-w-0">
                  <strong className="block text-ink truncate">{t.title}</strong>
                  <span className="block text-xs text-ink3 mt-0.5">
                    {t.alias} · {t.replyCount} {t.replyCount === 1 ? "reply" : "replies"} · active {timeAgo(t.last_activity_at)}
                  </span>
                </span>
                <Icon name="arrow" size={14} className="mt-1 text-ink3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewThread({ spaceId }: { spaceId: string }) {
  const post = usePostCoproThread();
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  async function submit() {
    setErr(null);
    try {
      await post.mutateAsync({ spaceId, title, body });
      setTitle(""); setBody("");
    } catch (e: any) { setErr(e?.message ?? "We couldn't post that."); }
  }

  return (
    <div className="surface p-4 space-y-3">
      <Field label="Start a discussion">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Topic" maxLength={140} />
      </Field>
      <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Share what you know, or ask the group (optional)" maxLength={5000} />
      {err && <p className="text-sm text-crisis">{err}</p>}
      <div className="flex justify-end">
        <Button size="sm" onClick={submit} disabled={!title.trim() || post.isPending}>{post.isPending ? "Posting…" : "Post"}</Button>
      </div>
    </div>
  );
}

function ThreadView({ space, thread, canWrite, onBack }: { space: CoproSpace; thread: CoproThread; canWrite: boolean; onBack: () => void }) {
  const { userId } = useSession();
  const { data: replies = [] } = useCoproReplies(thread.id);
  const reply = usePostCoproReply();
  const del = useDeleteCoproThread();
  const delReply = useDeleteCoproReply();
  const [body, setBody] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const canDelete = thread.author_id === userId || space.myRole === "facilitator";

  async function send() {
    setErr(null);
    try { await reply.mutateAsync({ threadId: thread.id, spaceId: space.id, body }); setBody(""); }
    catch (e: any) { setErr(e?.message ?? "We couldn't post your reply."); }
  }

  return (
    <div>
      <button onClick={onBack} className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5">
        <Icon name="arrowLeft" size={14} /> All discussions
      </button>
      <article className="mt-3 surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar name={thread.alias} src={thread.avatar_url} size={40} />
            <div>
              <h2 className="font-display text-2xl leading-tight">{thread.title}</h2>
              <p className="text-xs text-ink3">{thread.alias} · {timeAgo(thread.created_at)}</p>
            </div>
          </div>
          {thread.author_id !== userId && (
            <ReportButton targetKind="post" targetTable="copro_threads" targetId={thread.id} targetLabel="this discussion" />
          )}
        </div>
        {thread.body && <p className="mt-4 text-[15px] leading-relaxed whitespace-pre-wrap">{thread.body}</p>}
        {canDelete && (
          <button
            onClick={async () => { if (confirm("Delete this discussion and its replies?")) { await del.mutateAsync({ id: thread.id, spaceId: space.id }); onBack(); } }}
            className="mt-3 text-xs text-ink3 hover:text-crisis"
          >
            Delete discussion
          </button>
        )}
      </article>

      <KnowledgePanel space={space} itemType="thread" itemId={thread.id} />

      <h3 className="font-display text-xl mt-6">Replies</h3>
      <ul className="mt-3 space-y-3">
        {replies.map((r) => (
          <li key={r.id} className="surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Avatar name={r.alias} src={r.avatar_url} size={28} />
                <span className="text-sm"><strong>{r.alias}</strong> <span className="text-ink3">· {timeAgo(r.created_at)}</span></span>
              </div>
              {r.author_id !== userId && (
                <ReportButton targetKind="comment" targetTable="copro_replies" targetId={r.id} targetLabel="this reply" />
              )}
            </div>
            <p className="mt-2 text-[15px] leading-relaxed whitespace-pre-wrap">{r.body}</p>
            {(r.author_id === userId || space.myRole === "facilitator") && (
              <button
                onClick={() => { if (confirm("Delete this reply?")) delReply.mutate({ id: r.id, threadId: thread.id }); }}
                disabled={delReply.isPending}
                className="mt-2 text-xs text-ink3 hover:text-crisis"
              >
                Delete reply
              </button>
            )}
          </li>
        ))}
      </ul>

      {canWrite && (
        <div className="mt-4 surface p-4 space-y-2">
          <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply" maxLength={5000} />
          {err && <p className="text-sm text-crisis">{err}</p>}
          <div className="flex justify-end">
            <Button size="sm" onClick={send} disabled={!body.trim() || reply.isPending}>{reply.isPending ? "Sending…" : "Reply"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
