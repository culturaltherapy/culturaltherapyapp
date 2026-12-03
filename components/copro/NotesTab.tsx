"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import type { Editor } from "@tiptap/react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ReportButton } from "@/components/moderation/ReportButton";
import { timeAgo } from "@/lib/utils";
import { useSession } from "@/lib/hooks/useSession";
import type { CoproSpace } from "@/lib/hooks/useCopro";
import {
  useCoproNotes, useCreateCoproNote, useRenameCoproNote, useDeleteCoproNote,
  useCoproNoteVersions, useSaveNoteVersion, type CoproNote, type CoproNoteVersion,
} from "@/lib/hooks/useCoproNotes";
import { sanitizeHtml } from "@/lib/copro/sanitize";
import { KnowledgePanel } from "@/components/copro/KnowledgePanel";

// The editor is browser-only and fairly large, so load it when a note is opened
const NoteEditor = dynamic(() => import("@/components/copro/NoteEditor").then((m) => m.NoteEditor), {
  ssr: false,
  loading: () => <p className="text-sm text-ink3">Opening note…</p>,
});

export function NotesTab({ space, openItemId }: { space: CoproSpace; openItemId?: string | null }) {
  const { data: notes = [], isLoading } = useCoproNotes(space.id);
  const create = useCreateCoproNote();
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  const [openId, setOpenId] = React.useState<string | null>(openItemId ?? null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (openItemId) setOpenId(openItemId); }, [openItemId]);

  const open = notes.find((n) => n.id === openId);
  if (open) return <NoteView space={space} note={open} canWrite={canWrite} onBack={() => setOpenId(null)} />;

  async function newNote() {
    setErr(null);
    try { setOpenId(await create.mutateAsync({ spaceId: space.id, title: "Untitled note" })); }
    catch (e: any) { setErr(e?.message ?? "We couldn't create a note."); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-ink2 max-w-prose">
          Write together: everyone in the space can edit a note at the same time and see each other's cursors. Type @ to link documents, discussions and decisions.
        </p>
        {canWrite && <Button size="sm" onClick={newNote} disabled={create.isPending}><Icon name="plus" size={14} /> New note</Button>}
      </div>
      {err && <p className="text-sm text-crisis">{err}</p>}
      {isLoading ? <p className="text-sm text-ink3">Loading…</p> : notes.length === 0 ? (
        <p className="text-sm text-ink3">No notes yet.</p>
      ) : (
        <ul className="surface divide-y divide-line">
          {notes.map((n) => (
            <li key={n.id}>
              <button onClick={() => setOpenId(n.id)} className="w-full text-left px-4 py-3 flex items-start gap-3">
                <span className="flex-1 min-w-0">
                  <strong className="block text-ink truncate">{n.title}</strong>
                  {n.preview && <span className="block text-sm text-ink2 truncate">{n.preview}</span>}
                  <span className="block text-xs text-ink3 mt-0.5">
                    Edited {timeAgo(n.updated_at)}{n.editorAlias ? ` by ${n.editorAlias}` : ""}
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

function NoteView({ space, note, canWrite, onBack }: { space: CoproSpace; note: CoproNote; canWrite: boolean; onBack: () => void }) {
  const { userId } = useSession();
  const rename = useRenameCoproNote();
  const del = useDeleteCoproNote();
  const [title, setTitle] = React.useState(note.title);
  const [showVersions, setShowVersions] = React.useState(false);
  const editorRef = React.useRef<Editor | null>(null);
  const onReady = React.useCallback((e: Editor) => { editorRef.current = e; }, []);
  const canDelete = note.created_by === userId || space.myRole === "facilitator";

  React.useEffect(() => setTitle(note.title), [note.title]);

  return (
    <div>
      <button onClick={onBack} className="text-sm text-ink3 hover:text-ink inline-flex items-center gap-1.5">
        <Icon name="arrowLeft" size={14} /> All notes
      </button>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {canWrite ? (
          <Input
            aria-label="Note title"
            value={title}
            maxLength={140}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => { if (title.trim() && title !== note.title) rename.mutate({ spaceId: space.id, noteId: note.id, title }); }}
            className="font-display text-2xl max-w-xl"
          />
        ) : <h2 className="font-display text-2xl">{note.title}</h2>}
        <div className="flex items-center gap-3 text-sm">
          <button onClick={() => setShowVersions(true)} className="text-terracotta hover:underline">Version history</button>
          {note.created_by !== userId && <ReportButton targetKind="post" targetTable="copro_notes" targetId={note.id} targetLabel="this note" />}
          {canDelete && (
            <button className="text-ink3 hover:text-crisis" onClick={async () => {
              if (confirm(`Delete "${note.title}"? Its version history goes too. This can't be undone.`)) {
                await del.mutateAsync({ spaceId: space.id, noteId: note.id }); onBack();
              }
            }}>Delete</button>
          )}
        </div>
      </div>

      <div className="mt-3">
        <NoteEditor space={space} noteId={note.id} onReady={onReady} />
      </div>

      <KnowledgePanel space={space} itemType="note" itemId={note.id} />

      {showVersions && (
        <VersionHistory
          noteId={note.id}
          canWrite={canWrite}
          onClose={() => setShowVersions(false)}
          onRestore={(v) => {
            // Restoring replaces the content for everyone (it's an ordinary edit, so it syncs and saves)
            editorRef.current?.commands.setContent(sanitizeHtml(v.content_html));
            setShowVersions(false);
          }}
        />
      )}
    </div>
  );
}

function VersionHistory({ noteId, canWrite, onClose, onRestore }: {
  noteId: string; canWrite: boolean; onClose: () => void; onRestore: (v: CoproNoteVersion) => void;
}) {
  const { data: versions = [], isLoading } = useCoproNoteVersions(noteId);
  const saveVersion = useSaveNoteVersion();
  const [viewing, setViewing] = React.useState<CoproNoteVersion | null>(null);
  const [label, setLabel] = React.useState("");

  return (
    <Modal open onClose={onClose} size="lg" title={viewing ? `Version from ${new Date(viewing.created_at).toLocaleString("en-GB")}` : "Version history"}
      footer={viewing ? (
        <div className="flex justify-between gap-2">
          <Button size="sm" variant="outline" onClick={() => setViewing(null)}>Back to versions</Button>
          {canWrite && (
            <Button size="sm" onClick={() => { if (confirm("Replace the note with this version for everyone? You can restore the current text later from the history.")) onRestore(viewing); }}>
              Restore this version
            </Button>
          )}
        </div>
      ) : undefined}
    >
      {viewing ? (
        <div className="copro-note-version text-[15px] leading-relaxed" dangerouslySetInnerHTML={{ __html: sanitizeHtml(viewing.content_html) }} />
      ) : (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex flex-wrap gap-2 items-center">
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name this version (optional)" maxLength={140} className="flex-1 min-w-[200px]" />
              <Button size="sm" variant="outline" disabled={saveVersion.isPending}
                onClick={async () => { await saveVersion.mutateAsync({ noteId, label }); setLabel(""); }}>
                Save current version
              </Button>
            </div>
          )}
          <p className="text-xs text-ink3">A version is also kept automatically every 10 minutes while people are editing.</p>
          {isLoading ? <p className="text-sm text-ink3">Loading…</p> : versions.length === 0 ? (
            <p className="text-sm text-ink3">No versions yet.</p>
          ) : (
            <ul className="divide-y divide-line border border-line rounded-md">
              {versions.map((v) => (
                <li key={v.id}>
                  <button onClick={() => setViewing(v)} className="w-full text-left px-3 py-2.5 text-sm">
                    <strong>{v.label || new Date(v.created_at).toLocaleString("en-GB")}</strong>
                    <span className="block text-xs text-ink3">{v.alias} · {timeAgo(v.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
