// Cleans HTML before it's shown: Word documents converted in the browser, and
// saved note versions (written by members' browsers, so never fully trusted).
// Keeps plain formatting only: no scripts, frames, styles or event handlers;
// links only to http(s)/mailto (opened in a new tab); images only inline data.

export function sanitizeHtml(html: string): string {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return "";
  root.querySelectorAll("script, style, iframe, object, embed, link, meta, form, input, button, textarea, select, svg, math")
    .forEach((el) => el.remove());
  root.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "style" || name === "srcdoc" || name === "formaction") el.removeAttribute(attr.name);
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
