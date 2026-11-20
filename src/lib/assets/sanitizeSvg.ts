const FORBIDDEN_ELEMENTS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video", "link", "meta", "animate", "set", "animatetransform", "animatemotion"]);
const SAFE_DATA_URI = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

export class SvgSanitizeError extends Error {}

function isSafeReference(value: string): boolean {
  const v = value.trim();
  return v.startsWith("#") || SAFE_DATA_URI.test(v);
}

/** Remove @import and any url() that isn't a local #fragment or a safe data URI. */
function cleanCss(css: string): string {
  return css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (m, _q: string, target: string) => (isSafeReference(target) ? m : "none"));
}

/**
 * Defence-in-depth sanitiser. SVGs are only ever drawn through <img>/canvas (where scripts don't run),
 * but we still strip scripts, event handlers, foreign content and external references so an
 * uploaded file can't misbehave if it is ever inlined or opened directly.
 * Requires a DOM (DOMParser / XMLSerializer) — call from the browser.
 */
export function sanitizeSvg(source: string): string {
  const doc = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length > 0 || root.localName.toLowerCase() !== "svg") {
    throw new SvgSanitizeError("This file isn't a valid SVG.");
  }

  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (FORBIDDEN_ELEMENTS.has(child.localName.toLowerCase())) {
        child.remove();
        continue;
      }
      walk(child);
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if (name.startsWith("on")) el.removeAttribute(attr.name);
      else if ((name === "href" || name === "xlink:href") && !isSafeReference(value)) el.removeAttribute(attr.name);
      else if (/javascript:/i.test(value)) el.removeAttribute(attr.name);
      else if (name === "style") el.setAttribute(attr.name, cleanCss(value));
    }
    if (el.localName.toLowerCase() === "style" && el.textContent) el.textContent = cleanCss(el.textContent);
  };
  walk(root);

  if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(root);
}

/** Natural size from width/height attributes (px) or the viewBox; null if neither is usable. */
export function svgIntrinsicSize(svg: string): { width: number; height: number } | null {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  const num = (v: string | null) => (v && /^[\d.]+(px)?$/.test(v.trim()) ? parseFloat(v) : NaN);
  const w = num(root.getAttribute("width"));
  const h = num(root.getAttribute("height"));
  if (w > 0 && h > 0) return { width: w, height: h };
  const vb = root.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb[2]! > 0 && vb[3]! > 0) return { width: vb[2]!, height: vb[3]! };
  return null;
}
