"use client";
// Phone photos are often 3–5 MB. Profile pictures never show bigger than a
// few hundred pixels, so shrink them in the browser before uploading: a
// quicker upload for the member and a much lighter app for everyone else.

const MAX_SIDE = 1024;

/** Returns a JPEG no larger than 1024px on its longest side (or the original if it can't). */
export async function shrinkImage(file: Blob, maxSide = MAX_SIDE): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as any);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 400_000) { bitmap.close?.(); return file; }
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

/** Same, but returns a data URL (used where the picture is kept before upload). */
export async function shrinkImageToDataURL(file: Blob, maxSide = MAX_SIDE): Promise<string> {
  const blob = await shrinkImage(file, maxSide);
  return await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
