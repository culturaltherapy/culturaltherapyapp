"use client";
// One shared note, edited live by everyone in the space at once.
// Yjs keeps everyone's edits merged; SupabaseYjsProvider carries them between
// browsers; this component saves the merged state every few seconds.

import * as React from "react";
import { useRouter } from "next/navigation";
import * as Y from "yjs";
import { useEditor, EditorContent, ReactRenderer, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCursor from "@tiptap/extension-collaboration-cursor";
import Placeholder from "@tiptap/extension-placeholder";
import Mention from "@tiptap/extension-mention";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useSession } from "@/lib/hooks/useSession";
import { cn } from "@/lib/utils";
import { SupabaseYjsProvider, toBase64, fromBase64, type ProviderStatus } from "@/lib/copro/supabaseYjsProvider";
import { loadCoproNoteState, saveCoproNoteState } from "@/lib/hooks/useCoproNotes";
import { useCoproItemIndex, ITEM_TAB, type CoproItemRef } from "@/lib/hooks/useCoproKnowledge";
import { MentionList, type MentionListHandle } from "@/components/copro/MentionList";
import type { CoproSpace } from "@/lib/hooks/useCopro";

const SAVE_DELAY_MS = 2000;

/** A steady colour per person for their cursor. */
function colourFor(id: string) {
  const palette = ["#b3563a", "#2f4a32", "#5b4b8a", "#a0662a", "#2b6c7f", "#8a3b5b", "#4d6b2f"];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

type SaveState = "saved" | "saving" | "unsaved" | "error";

export function NoteEditor({ space, noteId, onReady }: {
  space: CoproSpace;
  noteId: string;
  onReady?: (editor: Editor) => void;
}) {
  const [loaded, setLoaded] = React.useState<{ doc: Y.Doc; provider: SupabaseYjsProvider } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<ProviderStatus>("connecting");
  const canWrite = (space.myRole === "facilitator" || space.myRole === "contributor") && !space.archived_at;

  // Load the saved state, then connect to the live channels
  React.useEffect(() => {
    let cancelled = false;
    let provider: SupabaseYjsProvider | null = null;
    const doc = new Y.Doc();
    (async () => {
      try {
        const saved = await loadCoproNoteState(noteId);
        if (cancelled) return;
        if (saved) Y.applyUpdate(doc, fromBase64(saved), "load");
        const supa = getSupabaseBrowser();
        if (!supa) throw new Error("Notes need a connection to the app's database.");
        provider = new SupabaseYjsProvider(supa, noteId, doc, canWrite, setStatus);
        provider.connect();
        setLoaded({ doc, provider });
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "We couldn't open this note.");
      }
    })();
    return () => {
      cancelled = true;
      provider?.destroy();
      doc.destroy();
    };
  }, [noteId, canWrite]);

  if (error) return <p className="text-sm text-crisis">{error}</p>;
  if (!loaded) return <p className="text-sm text-ink3">Opening note…</p>;
  return (
    <LiveEditor
      key={noteId}
      space={space}
      noteId={noteId}
      doc={loaded.doc}
      provider={loaded.provider}
      canWrite={canWrite}
      status={status}
      onReady={onReady}
    />
  );
}

function LiveEditor({ space, noteId, doc, provider, canWrite, status, onReady }: {
  space: CoproSpace; noteId: string; doc: Y.Doc; provider: SupabaseYjsProvider;
  canWrite: boolean; status: ProviderStatus; onReady?: (editor: Editor) => void;
}) {
  const router = useRouter();
  const { userId, profile } = useSession();
  const index = useCoproItemIndex(space.id);
  const indexRef = React.useRef<CoproItemRef[]>([]);
  indexRef.current = index.items.filter((i) => !(i.type === "note" && i.id === noteId));
  const [saveState, setSaveState] = React.useState<SaveState>("saved");
  const [people, setPeople] = React.useState<{ name: string; color: string }[]>([]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorRef = React.useRef<Editor | null>(null);

  const me = React.useMemo(() => ({
    name: (profile as any)?.alias ?? "Member",
    color: colourFor(userId ?? "me"),
  }), [profile, userId]);

  const save = React.useCallback(async () => {
    const editor = editorRef.current;
    if (!editor || !canWrite) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSaveState("saving");
    try {
      const mentions: { type: string; id: string }[] = [];
      editor.state.doc.descendants((node) => {
        if (node.type.name === "mention" && typeof node.attrs.id === "string") {
          const [type, id] = node.attrs.id.split(":");
          if (type && id) mentions.push({ type, id });
        }
      });
      await saveCoproNoteState({
        noteId,
        state: toBase64(Y.encodeStateAsUpdate(doc)),
        html: editor.getHTML(),
        text: editor.getText(),
        mentions,
      });
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, [canWrite, doc, noteId]);

  // Save a couple of seconds after local edits stop
  React.useEffect(() => {
    if (!canWrite) return;
    const onUpdate = (_u: Uint8Array, origin: unknown) => {
      if (origin === provider || origin === "load") return;
      setSaveState("unsaved");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(save, SAVE_DELAY_MS);
    };
    doc.on("update", onUpdate);
    const flush = () => { if (timer.current) save(); };
    window.addEventListener("beforeunload", flush);
    return () => {
      doc.off("update", onUpdate);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [doc, provider, canWrite, save]);

  // Who else is here
  React.useEffect(() => {
    const refresh = () => {
      const list: { name: string; color: string }[] = [];
      provider.awareness.getStates().forEach((s: any, clientId: number) => {
        if (clientId !== doc.clientID && s?.user) list.push(s.user);
      });
      setPeople(list);
    };
    provider.awareness.on("change", refresh);
    refresh();
    return () => provider.awareness.off("change", refresh);
  }, [provider, doc]);

  const editor = useEditor({
    immediatelyRender: false,
    editable: canWrite,
    extensions: [
      StarterKit.configure({ history: false }),
      Collaboration.configure({ document: doc }),
      CollaborationCursor.configure({ provider: { awareness: provider.awareness } as any, user: me }),
      Placeholder.configure({ placeholder: canWrite ? "Start writing. Type @ to link a document, note, discussion or decision." : "" }),
      Mention.configure({
        HTMLAttributes: { class: "copro-mention" },
        renderText: ({ node }) => `@${node.attrs.label ?? ""}`,
        renderHTML: ({ options, node }) => [
          "span",
          { ...options.HTMLAttributes, "data-type": "mention", "data-id": node.attrs.id, role: "link", tabindex: "0" },
          `@${node.attrs.label ?? ""}`,
        ],
        suggestion: {
          char: "@",
          items: ({ query }: { query: string }) => {
            const q = query.toLowerCase();
            return indexRef.current.filter((i) => i.title.toLowerCase().includes(q)).slice(0, 8);
          },
          render: () => {
            let component: ReactRenderer<MentionListHandle> | null = null;
            let box: HTMLDivElement | null = null;
            const place = (rect: DOMRect | null | undefined) => {
              if (!box || !rect) return;
              const top = rect.bottom + window.scrollY + 6;
              const left = Math.min(rect.left + window.scrollX, window.scrollX + window.innerWidth - 300);
              box.style.top = `${top}px`;
              box.style.left = `${Math.max(8, left)}px`;
            };
            return {
              onStart: (props: any) => {
                component = new ReactRenderer(MentionList, { props, editor: props.editor });
                box = document.createElement("div");
                box.style.position = "absolute";
                box.style.zIndex = "60";
                box.appendChild(component.element);
                document.body.appendChild(box);
                place(props.clientRect?.());
              },
              onUpdate: (props: any) => {
                component?.updateProps(props);
                place(props.clientRect?.());
              },
              onKeyDown: (props: any) => {
                if (props.event.key === "Escape") { box?.remove(); box = null; return true; }
                return component?.ref?.onKeyDown(props.event) ?? false;
              },
              onExit: () => {
                box?.remove(); box = null;
                component?.destroy(); component = null;
              },
            };
          },
        },
      }),
    ],
  }, [doc, provider, canWrite]);

  React.useEffect(() => {
    editorRef.current = editor ?? null;
    if (editor) onReady?.(editor);
  }, [editor, onReady]);

  // Keep my name/colour on my cursor up to date
  React.useEffect(() => {
    if (editor) editor.commands.updateUser?.(me);
  }, [editor, me]);

  // Clicking an @-link opens that item
  function onClick(e: React.MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-type="mention"]') as HTMLElement | null;
    const id = el?.getAttribute("data-id");
    if (!id) return;
    const [type, itemId] = id.split(":") as [keyof typeof ITEM_TAB, string];
    if (ITEM_TAB[type] && itemId) router.push(`/coproduce/${space.id}?tab=${ITEM_TAB[type]}&item=${itemId}`);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink3">
        <div className="flex items-center gap-2">
          <span className={cn("inline-block h-2 w-2 rounded-full", status === "connected" ? "bg-forest" : status === "offline" ? "bg-crisis" : "bg-ochre")} aria-hidden />
          {status === "connected" ? "Live" : status === "offline" ? "Offline: changes will sync when you reconnect" : "Connecting…"}
          {people.length > 0 && (
            <span className="flex items-center gap-1 ml-2">
              {people.slice(0, 6).map((p, i) => (
                <span key={i} className="px-1.5 py-0.5 rounded text-bone" style={{ background: p.color }}>{p.name}</span>
              ))}
              {people.length > 6 && <span>+{people.length - 6}</span>}
            </span>
          )}
        </div>
        {canWrite ? (
          <span>{saveState === "saving" ? "Saving…" : saveState === "unsaved" ? "Unsaved changes" : saveState === "error" ? <button className="text-crisis underline" onClick={save}>Couldn't save. Try again</button> : "Saved"}</span>
        ) : <span>Read only</span>}
      </div>

      {canWrite && editor && <Toolbar editor={editor} />}

      <div onClick={onClick} className="mt-2 surface p-4 min-h-[40vh] copro-note">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const btn = (label: string, active: boolean, run: () => void, aria?: string) => (
    <button type="button" onClick={run} aria-pressed={active} aria-label={aria ?? label}
      className={cn("px-2.5 py-1.5 rounded-md text-sm border", active ? "bg-ink text-bone border-ink" : "border-line hover:bg-ink/5")}>
      {label}
    </button>
  );
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" role="toolbar" aria-label="Formatting">
      {btn("B", editor.isActive("bold"), () => editor.chain().focus().toggleBold().run(), "Bold")}
      {btn("I", editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), "Italic")}
      {btn("H2", editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), "Heading")}
      {btn("H3", editor.isActive("heading", { level: 3 }), () => editor.chain().focus().toggleHeading({ level: 3 }).run(), "Subheading")}
      {btn("• List", editor.isActive("bulletList"), () => editor.chain().focus().toggleBulletList().run(), "Bulleted list")}
      {btn("1. List", editor.isActive("orderedList"), () => editor.chain().focus().toggleOrderedList().run(), "Numbered list")}
      {btn("Quote", editor.isActive("blockquote"), () => editor.chain().focus().toggleBlockquote().run())}
      {btn("@ Link", false, () => editor.chain().focus().insertContent("@").run(), "Link to an item")}
    </div>
  );
}
