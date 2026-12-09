"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { useCreatePost, VIS_OPTIONS, type Visibility } from "@/lib/hooks/useWallPosts";
import { useActiveNetwork } from "@/lib/networks";
import {
  useUploadMedia,
  inferMediaKind,
  MAX_FILE_BYTES,
  MAX_MEDIA_ITEMS,
  useProfileMedia,
} from "@/lib/hooks/useProfileMedia";
import { useSession } from "@/lib/hooks/useSession";

const MAX = 500;
const ACCEPTED = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm";

export function PostComposer({
  fixedVisibility,
  placeholder = "Share a thought, a quote, or a moment of your week…",
  allowMedia = false,
}: {
  /** When set, hides the visibility picker and always posts at this
   *  visibility — used on the Community Wall, where posting anything other
   *  than "public" would just vanish from the screen you posted it on. */
  fixedVisibility?: Visibility;
  placeholder?: string;
  /** Community Wall: let members attach a photo or video. It's added to
   *  their profile media as Public and shown on the wall, with the text as
   *  its caption. */
  allowMedia?: boolean;
}) {
  const { network } = useActiveNetwork();
  const { userId } = useSession();
  const [body, setBody] = React.useState("");
  const [visibility, setVisibility] = React.useState<Visibility>(fixedVisibility ?? "tribe");
  const [err, setErr] = React.useState<string | null>(null);
  const create = useCreatePost();
  const upload = useUploadMedia();
  const { data: myMedia = [] } = useProfileMedia(allowMedia ? userId : null);

  const fileInput = React.useRef<HTMLInputElement>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState(0);
  React.useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErr(null);
    if (f.size > MAX_FILE_BYTES) { setErr("That file is larger than 500 MB."); return; }
    if (myMedia.length >= MAX_MEDIA_ITEMS) {
      setErr(`You already have ${MAX_MEDIA_ITEMS} photos and videos on your profile. Remove one there to share another.`);
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function clearFile() {
    setFile(null); setPreview(null); setProgress(0);
  }

  async function submit() {
    setErr(null);
    if (!body.trim() && !file) return;
    try {
      if (file) {
        await upload.mutateAsync({
          file, caption: body.trim(), network, visibility: "public", onWall: true,
          onProgress: (p) => setProgress(p),
        });
        clearFile();
      } else {
        await create.mutateAsync({ body: body.trim(), visibility, network });
      }
      setBody("");
    } catch (e: any) {
      setErr(e?.message ?? "Couldn't post. Try again.");
    }
  }

  const remaining = MAX - body.length;
  const tooLong = remaining < 0;
  const busy = create.isPending || upload.isPending;
  const kind = file ? inferMediaKind(file) : null;

  return (
    <div className="surface p-4">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={file ? "Add a caption (optional)…" : placeholder}
        rows={3}
        maxLength={MAX + 50}
        className="w-full bg-transparent border-0 outline-none resize-none text-[15px] placeholder:text-ink3"
      />

      {file && preview && (
        <div className="mt-2 relative inline-block max-w-full">
          {kind === "video" ? (
            <video src={preview} className="max-h-48 rounded-md" muted playsInline controls />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="max-h-48 rounded-md" />
          )}
          {!busy && (
            <button
              type="button"
              onClick={clearFile}
              aria-label="Remove photo or video"
              className="absolute top-1.5 right-1.5 h-8 w-8 rounded-full bg-ink/70 text-bone"
            >
              ×
            </button>
          )}
          {upload.isPending && (
            <div className="mt-1 h-1.5 rounded bg-ink/10 overflow-hidden">
              <div className="h-full bg-terracotta transition-all" style={{ width: `${Math.round(progress)}%` }} />
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 justify-between border-t border-line pt-3">
        {fixedVisibility ? (
          <div className="flex items-center gap-3 min-w-0">
            {allowMedia && !file && (
              <>
                <input ref={fileInput} type="file" accept={ACCEPTED} className="hidden" onChange={pick} />
                <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()} disabled={busy}>
                  Add photo/video
                </Button>
              </>
            )}
            <span className="text-xs text-ink3">
              {file
                ? "Goes on your profile as Public and on the Community Wall."
                : VIS_OPTIONS.find((v) => v.value === fixedVisibility)?.description ?? "Visible per this wall's rules."}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <label className="text-ink3" htmlFor="post-vis">Visibility</label>
            <select
              id="post-vis"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as Visibility)}
              className="rounded-md border border-line bg-bone px-2 py-1.5 text-sm"
            >
              {VIS_OPTIONS.map((v) => (
                <option key={v.value} value={v.value}>{v.label}</option>
              ))}
            </select>
            <span className="text-xs text-ink3 hidden sm:inline">
              {VIS_OPTIONS.find((v) => v.value === visibility)?.description}
            </span>
          </div>
        )}

        <div className="flex items-center gap-3">
          <span className={`text-xs ${tooLong ? "text-crisis" : "text-ink3"}`}>
            {remaining}
          </span>
          <Button
            size="sm"
            onClick={submit}
            disabled={busy || (!body.trim() && !file) || tooLong}
          >
            {upload.isPending ? `Uploading… ${Math.round(progress)}%` : create.isPending ? "Posting…" : "Post"}
          </Button>
        </div>
      </div>
      {err && <p className="mt-2 text-sm text-crisis">{err}</p>}
    </div>
  );
}
