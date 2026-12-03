"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ReportButton } from "@/components/moderation/ReportButton";
import { timeAgo } from "@/lib/utils";
import { useSession } from "@/lib/hooks/useSession";
import {
  useCoproDocuments, useUploadCoproDocument, useDeleteCoproDocument, coproSignedUrl, coproMimeFor,
  COPRO_DOC_ACCEPT, COPRO_DOC_MAX_BYTES,
  type CoproSpace, type CoproDocument, type CoproDocumentVersion,
} from "@/lib/hooks/useCopro";
import { formatBytes } from "@/components/copro/shared";
import { KnowledgePanel } from "@/components/copro/KnowledgePanel";

const KIND_LABEL = (mime: string) =>
  mime === "application/pdf" ? "PDF"
  : mime.includes("wordprocessingml") ? "Word"
  : mime.startsWith("image/") ? "Image"
  : "Text";

export function DocumentsTab({ space, openItemId }: { space: CoproSpace; openItemId?: string | null }) {
  const { data: docs = [], isLoading } = useCoproDocuments(space.id);
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;
  const [uploading, setUploading] = React.useState(false);
  const [viewing, setViewing] = React.useState<{ doc: CoproDocument; version: CoproDocumentVersion } | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink2 max-w-prose">
          Documents are private to this space. Only its members can open them.
        </p>
        {canWrite && <Button size="sm" onClick={() => setUploading(true)}><Icon name="plus" size={14} /> Add a document</Button>}
      </div>

      {isLoading ? <p className="text-sm text-ink3">Loading…</p> : docs.length === 0 ? (
        <p className="text-sm text-ink3">No documents yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {docs.map((d) => <DocCard key={d.id} space={space} doc={d} canWrite={canWrite} focused={d.id === openItemId} onOpen={(v) => setViewing({ doc: d, version: v })} />)}
        </ul>
      )}

      <UploadModal open={uploading} onClose={() => setUploading(false)} spaceId={space.id} />
      {viewing && <Viewer doc={viewing.doc} version={viewing.version} onClose={() => setViewing(null)} />}
    </div>
  );
}

function DocCard({ space, doc, canWrite, focused, onOpen }: {
  space: CoproSpace; doc: CoproDocument; canWrite: boolean; focused?: boolean; onOpen: (v: CoproDocumentVersion) => void;
}) {
  const [showKnowledge, setShowKnowledge] = React.useState(!!focused);
  const ref = React.useRef<HTMLLIElement>(null);
  React.useEffect(() => {
    if (focused) { setShowKnowledge(true); ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  }, [focused]);
  const { userId } = useSession();
  const del = useDeleteCoproDocument();
  const upload = useUploadCoproDocument();
  const [showVersions, setShowVersions] = React.useState(false);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const latest = doc.versions[0];
  const canDelete = doc.uploaded_by === userId || space.myRole === "facilitator";

  async function newVersion(file: File) {
    setErr(null); setProgress(0);
    try {
      await upload.mutateAsync({ spaceId: space.id, file, documentId: doc.id, currentVersion: doc.current_version, onProgress: setProgress });
    } catch (e: any) { setErr(e?.message ?? "Upload failed."); }
    finally { setProgress(null); }
  }

  return (
    <li ref={ref} className={`surface p-4 flex flex-col gap-2 ${showKnowledge ? "sm:col-span-2" : ""} ${focused ? "ring-2 ring-terracotta/40" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <button onClick={() => latest && onOpen(latest)} className="text-left min-w-0" disabled={!latest}>
          <strong className="block text-ink truncate">{doc.title}</strong>
          <span className="block text-xs text-ink3 mt-0.5">
            {latest ? `${KIND_LABEL(latest.mime)} · ${formatBytes(latest.size_bytes)} · ` : ""}v{doc.current_version} · {doc.alias} · {timeAgo(doc.updated_at)}
          </span>
        </button>
        {doc.uploaded_by !== userId && (
          <ReportButton targetKind="post" targetTable="copro_documents" targetId={doc.id} targetLabel="this document" />
        )}
      </div>
      {doc.description && <p className="text-sm text-ink2 line-clamp-3">{doc.description}</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {latest && <button onClick={() => onOpen(latest)} className="text-terracotta hover:underline">Open</button>}
        <button onClick={() => setShowKnowledge((v) => !v)} className="text-ink2 hover:underline">
          {showKnowledge ? "Hide links & corroboration" : "Links & corroboration"}
        </button>
        {doc.versions.length > 1 && (
          <button onClick={() => setShowVersions((v) => !v)} className="text-ink2 hover:underline">
            {showVersions ? "Hide versions" : `Versions (${doc.versions.length})`}
          </button>
        )}
        {canWrite && (
          <>
            <button onClick={() => fileRef.current?.click()} className="text-ink2 hover:underline" disabled={progress !== null}>Upload new version</button>
            <input ref={fileRef} type="file" accept={COPRO_DOC_ACCEPT} hidden
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) newVersion(f); }} />
          </>
        )}
        {canDelete && (
          <button
            onClick={async () => { if (confirm(`Delete "${doc.title}" and all its versions? This can't be undone.`)) await del.mutateAsync({ doc }); }}
            className="text-ink3 hover:text-crisis"
          >
            Delete
          </button>
        )}
      </div>
      {progress !== null && <p className="text-xs text-ink3">Uploading… {Math.round(progress)}%</p>}
      {err && <p className="text-xs text-crisis">{err}</p>}
      {showKnowledge && <KnowledgePanel space={space} itemType="document" itemId={doc.id} />}
      {showVersions && (
        <ul className="mt-1 border-t border-line pt-2 space-y-1">
          {doc.versions.map((v) => (
            <li key={v.id} className="text-xs text-ink2 flex items-center justify-between gap-2">
              <span>v{v.version} · {v.file_name} · {timeAgo(v.created_at)}</span>
              <button onClick={() => onOpen(v)} className="text-terracotta hover:underline">Open</button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function UploadModal({ open, onClose, spaceId }: { open: boolean; onClose: () => void; spaceId: string }) {
  const upload = useUploadCoproDocument();
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [progress, setProgress] = React.useState<number | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => { if (!open) { setFile(null); setTitle(""); setDescription(""); setErr(null); setProgress(null); } }, [open]);

  function pick(f: File | undefined) {
    setErr(null);
    if (!f) return;
    if (!coproMimeFor(f)) { setErr("That file type isn't supported. Use PDF, Word (.docx), an image, or a text file."); return; }
    if (f.size > COPRO_DOC_MAX_BYTES) { setErr("Files can be up to 50 MB."); return; }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  async function save() {
    if (!file) return;
    setErr(null); setProgress(0);
    try {
      await upload.mutateAsync({ spaceId, file, title, description, onProgress: setProgress });
      onClose();
    } catch (e: any) { setErr(e?.message ?? "Upload failed."); setProgress(null); }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a document"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={upload.isPending}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={!file || !title.trim() || upload.isPending}>
            {upload.isPending ? `Uploading… ${Math.round(progress ?? 0)}%` : "Upload"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="File" hint="PDF, Word (.docx), images or text, up to 50 MB.">
          <input type="file" accept={COPRO_DOC_ACCEPT} onChange={(e) => pick(e.target.files?.[0])} className="block text-sm" />
        </Field>
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} />
        </Field>
        <Field label="What is it? (optional)">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
        </Field>
        <p className="text-xs text-ink3">Only upload documents you have the right to share with this group.</p>
        {err && <p className="text-sm text-crisis">{err}</p>}
      </div>
    </Modal>
  );
}

/**
 * Word documents are converted to HTML in the browser. A crafted file could
 * carry a harmful link, so keep only plain formatting: drop scripts, frames and
 * event handlers, and only allow http(s) and mailto links (opened in a new tab).
 */
function sanitizeDocHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement;
  root.querySelectorAll("script, style, iframe, object, embed, link, meta, form, input, button").forEach((el) => el.remove());
  root.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "style" || name === "srcdoc") el.removeAttribute(attr.name);
    }
    if (el.tagName === "A") {
      const href = el.getAttribute("href") ?? "";
      if (!/^(https?:|mailto:)/i.test(href.trim())) el.removeAttribute("href");
      else { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
    }
    if (el.tagName === "IMG") {
      const src = el.getAttribute("src") ?? "";
      if (!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(src)) el.remove();
    }
  });
  return root.innerHTML;
}

/** Reads a document inside the app through a short-lived private link. */
function Viewer({ doc, version, onClose }: { doc: CoproDocument; version: CoproDocumentVersion; onClose: () => void }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [html, setHtml] = React.useState<string | null>(null);
  const [text, setText] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const isWord = version.mime.includes("wordprocessingml");
  const isText = version.mime.startsWith("text/");

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const signed = await coproSignedUrl(version.storage_path);
        if (cancelled) return;
        if (isWord) {
          const buf = await (await fetch(signed)).arrayBuffer();
          const mammoth = await import("mammoth");
          const res = await mammoth.convertToHtml({ arrayBuffer: buf });
          if (!cancelled) setHtml(sanitizeDocHtml(res.value));
        } else if (isText) {
          const t = await (await fetch(signed)).text();
          if (!cancelled) setText(t);
        } else {
          setUrl(signed);
        }
      } catch (e: any) {
        if (!cancelled) setErr(e?.message ?? "We couldn't open this document.");
      }
    })();
    return () => { cancelled = true; };
  }, [version.storage_path, isWord, isText]);

  async function download() {
    try { window.location.href = await coproSignedUrl(version.storage_path, true); }
    catch (e: any) { setErr(e?.message ?? "Download failed."); }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`${doc.title} · v${version.version}`}
      footer={
        <div className="flex justify-between gap-2">
          <Button variant="outline" size="sm" onClick={download}>Download</Button>
          <Button size="sm" onClick={onClose}>Close</Button>
        </div>
      }
    >
      {err ? <p className="text-sm text-crisis">{err}</p>
        : html !== null ? (
          // Converted and cleaned by sanitizeDocHtml above
          <div className="prose-sm max-w-none text-[15px] leading-relaxed [&_h1]:font-display [&_h1]:text-2xl [&_h2]:font-display [&_h2]:text-xl [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:border [&_td]:border [&_td]:p-1"
               dangerouslySetInnerHTML={{ __html: html }} />
        )
        : text !== null ? <pre className="whitespace-pre-wrap text-[14px] leading-relaxed font-sans">{text}</pre>
        : url ? (
          version.mime.startsWith("image/")
            ? <img src={url} alt={doc.title} className="max-w-full h-auto mx-auto" />
            : <iframe src={url} title={doc.title} className="w-full h-[70vh] border border-line rounded-md" />
        )
        : <p className="text-sm text-ink3">Opening…</p>}
    </Modal>
  );
}
