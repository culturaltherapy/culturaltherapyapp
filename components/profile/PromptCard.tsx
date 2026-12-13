"use client";

import * as React from "react";
import { InteractionsSection } from "@/components/interactions/InteractionsSection";
import { useSession } from "@/lib/hooks/useSession";
import { ReportButton } from "@/components/moderation/ReportButton";
import { PromptMediaView } from "@/components/profile/PromptMediaView";
import type { PromptMedia } from "@/lib/hooks/usePromptMedia";
import {
  usePromptInteractions,
  useLikePrompt,
  useUnlikePrompt,
  usePromptComments,
  useAddPromptComment,
  useDeletePromptComment,
} from "@/lib/hooks/usePromptInteractions";

export type PromptCardData = {
  id: string;
  question: string;
  answer: string;
  /** owner of the prompt — passed so we can suppress the Report button on self-views */
  user_id?: string;
  /** shown to the owner so they know who can read it */
  visibility?: string;
  /** A voice note, picture or video answer; `answer` is then an optional caption */
  media?: PromptMedia | null;
};

/**
 * One profile prompt with a heart + comments action row underneath.
 * Owner-side `allowLikes` / `allowComments` should reflect the prompt
 * owner's `allow_prompt_*` flags so viewers can't react if the owner
 * has switched the feature off.
 */
export function PromptCard({
  prompt,
  allowLikes = true,
  allowComments = true,
}: {
  prompt: PromptCardData;
  allowLikes?: boolean;
  allowComments?: boolean;
}) {
  const { userId } = useSession();

  const { data: interactions } = usePromptInteractions(prompt.id);
  const like = useLikePrompt();
  const unlike = useUnlikePrompt();
  const { data: comments = [], isLoading: commentsLoading } = usePromptComments(prompt.id);
  const addComment = useAddPromptComment();
  const delComment = useDeletePromptComment();

  const iLiked = interactions?.iLiked ?? false;
  const likeCount = interactions?.likeCount ?? 0;
  const commentCount = interactions?.commentCount ?? 0;
  const isOwn = userId != null && prompt.user_id != null && prompt.user_id === userId;

  function toggleLike() {
    if (iLiked) unlike.mutate(prompt.id);
    else like.mutate(prompt.id);
  }

  return (
    <li className="surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{prompt.question}</p>
          {prompt.media && (
            <PromptMediaView
              kind={prompt.media.kind}
              path={prompt.media.path}
              durationS={prompt.media.durationS}
              label={prompt.answer.trim() || prompt.question}
            />
          )}
          {prompt.answer.trim() && (
            prompt.media
              ? <p className="text-[15px] text-ink2 mt-2 leading-snug">{prompt.answer}</p>
              : <p className="font-display text-lg mt-1 italic leading-snug">&ldquo;{prompt.answer}&rdquo;</p>
          )}
          {isOwn && prompt.visibility && prompt.visibility !== "public" && (
            <p className="mt-2 text-xs text-ink3">
              {prompt.visibility === "private" ? "Only you can see this" : "Only your Tribe can see this"}
            </p>
          )}
        </div>
        {!isOwn && (
          <ReportButton
            targetKind="post"
            targetTable="profile_prompts"
            targetId={prompt.id}
            targetLabel="this prompt"
            variant="link"
            className="shrink-0"
          />
        )}
      </div>

      <InteractionsSection
        iLiked={iLiked}
        likeCount={likeCount}
        commentCount={commentCount}
        onToggleLike={toggleLike}
        pendingLike={like.isPending || unlike.isPending}
        comments={comments}
        isLoadingComments={commentsLoading}
        onAddComment={async (body) => {
          await addComment.mutateAsync({ promptId: prompt.id, body });
        }}
        onDeleteComment={async (commentId) => {
          await delComment.mutateAsync({ commentId, promptId: prompt.id });
        }}
        currentUserId={userId ?? null}
        variant="inline"
        allowLikes={allowLikes}
        allowComments={allowComments}
        commentsTable="prompt_comments"
      />
    </li>
  );
}
