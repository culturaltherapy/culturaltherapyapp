"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { VoiceNotePlayer } from "@/components/messages/VoiceNotePlayer";

type Props = {
  targetTable: string | null;
  targetId: string | null;
  /** Needed for reported conversations: their copy is saved with the report */
  reportId?: string | null;
};

/**
 * Fetch the row that a moderation report points at and render a compact
 * preview, so the moderator can read the reported content without
 * leaving the queue. Falls back to a small "(can't preview)" line if the
 * target_table isn't one we know how to render.
 */
export function ReportTargetPreview({ targetTable, targetId, reportId }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ["report_target", targetTable, targetId, reportId ?? null],
    enabled: !!targetTable && !!targetId,
    queryFn: async () => fetchTarget(targetTable!, targetId!, reportId ?? null),
    staleTime: 30_000,
  });

  if (!targetTable || !targetId) return null;

  if (isLoading) {
    return (
      <div className="mt-2 rounded-md bg-bone border border-line px-3 py-2">
        <div className="h-3 w-20 bg-line rounded animate-pulse" />
        <div className="h-3 w-3/4 mt-2 bg-line rounded animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mt-2 rounded-md bg-bone border border-line px-3 py-2 text-xs text-ink3 italic">
        Couldn't load the reported content — it may have been deleted.
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-md bg-bone border border-line px-3 py-2 text-sm text-ink2">
      {data.eyebrow && (
        <p className="text-[10px] font-mono uppercase tracking-wider text-ink3 mb-1">
          {data.eyebrow}
        </p>
      )}
      {data.title && (
        <p className="font-display text-base text-ink leading-tight mb-1">
          {data.title}
        </p>
      )}
      {data.body && (
        <p className="whitespace-pre-wrap line-clamp-6">{data.body}</p>
      )}
      {data.conversation && <ConversationCopy rows={data.conversation} />}
      {data.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.imageUrl}
          alt="Reported media"
          className="mt-2 max-h-40 rounded-md border border-line object-cover"
          loading="lazy"
        />
      )}
      {data.byline && (
        <p className="text-xs text-ink3 mt-1.5">— {data.byline}</p>
      )}
    </div>
  );
}

type CopyRow = {
  seq: number; sender_id: string | null; sender_alias: string | null; body: string; sent_at: string;
  media_kind?: string | null; media_path?: string | null; media_duration_s?: number | null;
};

type Preview = {
  eyebrow?: string;
  title?: string;
  body?: string;
  imageUrl?: string;
  byline?: string;
  conversation?: CopyRow[];
};

/** A reported conversation as it was when it was reported. */
function ConversationCopy({ rows }: { rows: CopyRow[] }) {
  if (rows.length === 0) return <p className="mt-1 text-xs text-ink3 italic">No messages were saved with this report. Reports made before 15 December 2026 don't include a copy of the conversation.</p>;
  const first = rows[0].sender_id;
  return (
    <ol className="mt-2 max-h-96 overflow-y-auto space-y-2 pr-1" aria-label="Reported conversation">
      {rows.map((m) => {
        const left = m.sender_id === first;
        return (
          <li key={m.seq} className={`flex flex-col ${left ? "items-start" : "items-end"}`}>
            <span className="text-[11px] text-ink3">
              {m.sender_alias ?? "Deleted account"} · {new Date(m.sent_at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            </span>
            <span className={`mt-0.5 max-w-[85%] rounded-xl px-3 py-1.5 whitespace-pre-wrap [overflow-wrap:anywhere] ${left ? "bg-ink/5 text-ink" : "bg-ink text-bone"}`}>
              {m.media_kind === "audio" && <VoiceNotePlayer path={m.media_path} durationS={m.media_duration_s} dark={!left} />}
              {m.body?.trim() ? <span className={m.media_kind ? "block mt-1.5" : ""}>{m.body}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

async function fetchTarget(table: string, id: string, reportId: string | null): Promise<Preview | null> {
  const supa = getSupabaseBrowser();
  if (!supa) return null;

  switch (table) {
    case "copro_spaces": {
      const { data } = await (supa as any)
        .from("copro_spaces").select("title, purpose, created_by").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.created_by);
      return { eyebrow: "Co-production space", title: data.title, body: data.purpose ?? "", byline: by ? `@${by}` : undefined };
    }
    case "copro_threads": {
      const { data } = await (supa as any)
        .from("copro_threads").select("title, body, author_id").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.author_id);
      return { eyebrow: "Co-production discussion", title: data.title, body: data.body ?? "", byline: by ? `@${by}` : undefined };
    }
    case "copro_replies": {
      const { data } = await (supa as any)
        .from("copro_replies").select("body, author_id").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.author_id);
      return { eyebrow: "Co-production reply", body: data.body, byline: by ? `@${by}` : undefined };
    }
    case "copro_documents": {
      const { data } = await (supa as any)
        .from("copro_documents").select("title, description, uploaded_by").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.uploaded_by);
      return { eyebrow: "Co-production document", title: data.title, body: data.description ?? "", byline: by ? `@${by}` : undefined };
    }
    case "copro_meetings": {
      const { data } = await (supa as any)
        .from("copro_meetings").select("title, description, created_by").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.created_by);
      return { eyebrow: "Co-production meeting", title: data.title, body: data.description ?? "", byline: by ? `@${by}` : undefined };
    }
    case "copro_notes": {
      const { data } = await (supa as any)
        .from("copro_notes").select("title, content_text, created_by").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.created_by);
      return { eyebrow: "Co-production note", title: data.title, body: (data.content_text ?? "").slice(0, 600), byline: by ? `@${by}` : undefined };
    }
    case "copro_decisions": {
      const { data } = await (supa as any)
        .from("copro_decisions").select("title, proposal, created_by").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.created_by);
      return { eyebrow: "Co-production decision", title: data.title, body: data.proposal, byline: by ? `@${by}` : undefined };
    }
    case "copro_decision_responses": {
      const { data } = await (supa as any)
        .from("copro_decision_responses").select("response, reason, user_id").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.user_id);
      return { eyebrow: `Decision response · ${data.response}`, body: data.reason ?? "", byline: by ? `@${by}` : undefined };
    }
    case "copro_corroborations": {
      const { data } = await (supa as any)
        .from("copro_corroborations").select("kind, note, anchor_quote, created_by").eq("id", id).maybeSingle();
      if (!data) return null;
      const by = await aliasFor(data.created_by);
      return { eyebrow: `Corroboration · ${data.kind}`, body: [data.note, data.anchor_quote && `"${data.anchor_quote}"`].filter(Boolean).join(" · "), byline: by ? `@${by}` : undefined };
    }
    case "posts": {
      const { data } = await (supa as any)
        .from("posts")
        .select("body, visibility, owner_id, created_at")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const owner = await aliasFor(data.owner_id);
      return {
        eyebrow: `Wall post · ${data.visibility ?? "?"}`,
        body: data.body,
        byline: owner ? `@${owner}` : undefined,
      };
    }
    case "post_comments": {
      const { data } = await (supa as any)
        .from("post_comments")
        .select("body, author_id, post_id, created_at")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const author = await aliasFor(data.author_id);
      return {
        eyebrow: "Wall comment",
        body: data.body,
        byline: author ? `@${author}` : undefined,
      };
    }
    case "profile_prompts": {
      const { data } = await (supa as any)
        .from("profile_prompts")
        .select("question, answer, user_id, visibility, media_kind, media_duration_s")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const owner = await aliasFor(data.user_id);
      return {
        eyebrow: `Profile prompt · ${data.visibility ?? "?"}`,
        title: data.question,
        // Media answers: say what it is; the moderator can play it on the
        // member's profile (moderators can read every prompt's file)
        body: [
          data.media_kind
            ? `[${data.media_kind === "audio" ? "Voice note" : data.media_kind === "image" ? "Picture" : "Video"}${data.media_duration_s ? `, ${Math.floor(data.media_duration_s / 60)}:${String(data.media_duration_s % 60).padStart(2, "0")}` : ""}. Open the profile to see or play it.]`
            : "",
          data.answer?.trim() ? `"${data.answer}"` : "",
        ].filter(Boolean).join(" "),
        byline: owner ? `@${owner}` : undefined,
      };
    }
    case "prompt_comments": {
      const { data } = await (supa as any)
        .from("prompt_comments")
        .select("body, author_id")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const author = await aliasFor(data.author_id);
      return {
        eyebrow: "Prompt comment",
        body: data.body,
        byline: author ? `@${author}` : undefined,
      };
    }
    case "media_comments": {
      const { data } = await (supa as any)
        .from("media_comments")
        .select("body, author_id")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const author = await aliasFor(data.author_id);
      return {
        eyebrow: "Media comment",
        body: data.body,
        byline: author ? `@${author}` : undefined,
      };
    }
    case "profile_media": {
      const { data } = await (supa as any)
        .from("profile_media")
        .select("url, caption, kind, owner_id")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const owner = await aliasFor(data.owner_id);
      const isVideo = data.kind === "video";
      return {
        eyebrow: `Gallery ${isVideo ? "video" : "photo"}`,
        body: data.caption ?? "(no caption)",
        imageUrl: isVideo ? undefined : data.url,
        byline: owner ? `@${owner}` : undefined,
      };
    }
    case "discussion_posts": {
      const { data } = await (supa as any)
        .from("discussion_posts")
        .select("title, body, author_id, parent_id, created_at")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      const author = await aliasFor(data.author_id);
      const isReply = data.parent_id != null;
      return {
        eyebrow: isReply ? "Discussion reply" : "Discussion thread",
        title: data.title ?? undefined,
        body: data.body,
        byline: author ? `@${author}` : undefined,
      };
    }
    case "dm_threads": {
      // Moderators can't read conversations. A reported one is copied into
      // the report when it's made (migration 059), and that copy is all
      // moderators see: nothing sent afterwards.
      if (!reportId) return null;
      const { data } = await (supa as any)
        .from("mod_report_messages")
        .select("seq, sender_id, sender_alias, body, sent_at, media_kind, media_path, media_duration_s")
        .eq("report_id", reportId)
        .order("seq", { ascending: true });
      const rows = (data ?? []) as CopyRow[];
      const people = Array.from(new Set(rows.map((m) => m.sender_alias ?? "Deleted account")));
      return {
        eyebrow: `Direct message conversation · ${rows.length} message${rows.length === 1 ? "" : "s"}, as it was when reported`,
        body: people.length > 0 ? `Between ${people.map((p) => `@${p}`).join(" and ")}` : undefined,
        conversation: rows,
      };
    }
    case "connections": {
      // A note sent with a connection request (moderators can read it once reported)
      const { data } = await (supa as any)
        .from("connections").select("message, requester_id, recipient_id").eq("id", id).maybeSingle();
      if (!data) return null;
      const [from, to] = await Promise.all([aliasFor(data.requester_id), aliasFor(data.recipient_id)]);
      return {
        eyebrow: "Connection request note",
        body: data.message ? `"${data.message}"` : "(no note)",
        byline: `@${from ?? "?"} to @${to ?? "?"}`,
      };
    }
    case "profiles": {
      const { data } = await (supa as any)
        .from("profiles")
        .select("alias, bio, country, city, avatar_url")
        .eq("id", id)
        .maybeSingle();
      if (!data) return null;
      return {
        eyebrow: "Profile",
        title: data.alias ?? "(no alias)",
        body: [data.bio, [data.city, data.country].filter(Boolean).join(", ")].filter(Boolean).join("\n"),
        imageUrl: data.avatar_url ?? undefined,
      };
    }
    default:
      return null;
  }
}

async function aliasFor(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const supa = getSupabaseBrowser();
  if (!supa) return null;
  const { data } = await (supa as any)
    .from("profiles")
    .select("alias")
    .eq("id", userId)
    .maybeSingle();
  return data?.alias ?? null;
}
