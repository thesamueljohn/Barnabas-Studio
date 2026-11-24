import type { DesignElement, Page, Project, TextElement } from "@/lib/document/schema";
import type { Layout } from "@/lib/text/layout";

/**
 * Vector SVG export for the content SVG can express faithfully: colour/solid backgrounds, rectangles, ellipses,
 * lines/arrows and text. Pictures and picture backgrounds are NOT supported (their cropping, fitting and filters
 * can't be reproduced as plain SVG), so a page containing them is refused with a reason and PNG/PDF should be used.
 */
export interface SvgDeps {
  /** Positioned lines of a text element, as the editor lays it out. */
  layoutOf: (el: TextElement) => Layout;
  /** Maps a stored font label to a CSS font-family list. */
  fontFamily: (label: string) => string;
  /** Embedded @font-face rules for fonts the user installed or uploaded (empty for built-in fonts). */
  fontCss?: string;
}

export interface SvgSupport {
  ok: boolean;
  /** Why it can't be exported (when !ok). */
  reasons: string[];
  /** Things that export but differ from the canvas (always shown to the user). */
  notes: string[];
}

export function svgSupport(page: Page, embeddedFamilies: ReadonlySet<string> = new Set(), bundledFamily: (f: string) => boolean = () => false): SvgSupport {
  const reasons: string[] = [];
  const notes: string[] = [];
  if (page.background.kind === "image") reasons.push("this page has a picture background");
  if (page.elements.some((e) => e.type === "image" && !e.hidden)) reasons.push("this page contains pictures");
  const families = new Set(page.elements.flatMap((e) => (e.type === "text" && !e.hidden ? [e.fontFamily] : [])));
  const loose = [...families].filter((f) => !embeddedFamilies.has(f));
  if (loose.length) {
    const builtin = loose.filter(bundledFamily);
    if (builtin.length) notes.push(`Fonts (${builtin.join(", ")}) are not embedded in the SVG; it looks right only where they are installed.`);
    const other = loose.filter((f) => !bundledFamily(f));
    if (other.length) notes.push(`Fonts (${other.join(", ")}) are not available here to embed, so a fallback font is used.`);
  }
  if (page.elements.some((e) => e.type === "text" && !e.hidden && e.align === "justify")) notes.push("Justified text is exported left-aligned.");
  return { ok: reasons.length === 0, reasons, notes };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n: number) => String(Math.round(n * 1000) / 1000);

function transform(el: DesignElement): string {
  const rot = el.rotation ? ` rotate(${num(el.rotation)})` : "";
  return `translate(${num(el.x)} ${num(el.y)})${rot}`;
}

/** Konva rotates about each element's top-left (x, y), which is what `translate + rotate` does. */
function elementSvg(el: DesignElement, deps: SvgDeps, defs: string[]): string {
  const opacity = el.opacity < 1 ? ` opacity="${num(el.opacity)}"` : "";
  const open = `<g transform="${transform(el)}"${opacity}>`;
  switch (el.type) {
    case "shape": {
      const stroke = el.strokeWidth > 0 ? ` stroke="${el.stroke}" stroke-width="${num(el.strokeWidth)}"` : "";
      if (el.shape === "ellipse") return `${open}<ellipse cx="${num(el.width / 2)}" cy="${num(el.height / 2)}" rx="${num(el.width / 2)}" ry="${num(el.height / 2)}" fill="${el.fill}"${stroke}/></g>`;
      const r = Math.min(el.cornerRadius, el.width / 2, el.height / 2);
      return `${open}<rect width="${num(el.width)}" height="${num(el.height)}"${r > 0 ? ` rx="${num(r)}"` : ""} fill="${el.fill}"${stroke}/></g>`;
    }
    case "line": {
      const y = el.height / 2;
      const head = Math.max(14, el.strokeWidth * 3.5);
      const arrow = el.arrowHead ? `<polygon points="${num(el.width)},${num(y)} ${num(el.width - head)},${num(y - head / 2)} ${num(el.width - head)},${num(y + head / 2)}" fill="${el.stroke}"/>` : "";
      const end = el.arrowHead ? el.width - head * 0.9 : el.width;
      return `${open}<line x1="0" y1="${num(y)}" x2="${num(end)}" y2="${num(y)}" stroke="${el.stroke}" stroke-width="${num(el.strokeWidth)}" stroke-linecap="round"/>${arrow}</g>`;
    }
    case "text": {
      const layout = deps.layoutOf(el);
      let filter = "";
      if (el.shadow) {
        const id = `shadow-${defs.length}`;
        defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${num(el.shadow.offsetX)}" dy="${num(el.shadow.offsetY)}" stdDeviation="${num(el.shadow.blur / 2)}" flood-color="${el.shadow.color}" flood-opacity="${num(el.shadow.opacity)}"/></filter>`);
        filter = ` filter="url(#${id})"`;
      }
      const family = esc(deps.fontFamily(el.fontFamily));
      const parts: string[] = [];
      const highlights: string[] = [];
      for (const line of layout.lines) {
        for (const f of line.fragments) {
          if (f.style.highlight) highlights.push(`<rect x="${num(f.x)}" y="${num(line.y)}" width="${num(f.width)}" height="${num(layout.lineHeight)}" fill="${f.style.highlight}"/>`);
          if (f.text === "") continue;
          parts.push(
            `<text x="${num(f.x)}" y="${num(line.y + layout.lineHeight / 2)}" font-weight="${f.style.fontWeight}"${f.style.italic ? ' font-style="italic"' : ""}${f.style.underline ? ' text-decoration="underline"' : ""} fill="${f.style.color}" xml:space="preserve">${esc(f.text)}</text>`,
          );
        }
      }
      const spacing = el.letterSpacing ? ` letter-spacing="${num(el.letterSpacing)}"` : "";
      return `${open}<g${filter}>${highlights.join("")}<g font-family="${family}" font-size="${num(el.fontSize)}" dominant-baseline="central"${spacing}>${parts.join("")}</g></g></g>`;
    }
    case "image":
      return ""; // refused earlier by svgSupport
  }
}

/** One page as an SVG document (string). Throws if the page contains unsupported content. */
export function buildPageSvg(project: Pick<Project, "width" | "height" | "name">, page: Page, deps: SvgDeps, options: { transparent?: boolean } = {}): string {
  const support = svgSupport(page);
  if (!support.ok) throw new Error(`SVG can't represent this page: ${support.reasons.join(" and ")}.`);
  const defs: string[] = [];
  const body = page.elements.filter((e) => !e.hidden).map((e) => elementSvg(e, deps, defs)).join("\n  ");
  const bg = page.background.kind === "color" && !options.transparent ? `<rect width="${project.width}" height="${project.height}" fill="${page.background.color}"/>` : "";
  const style = deps.fontCss ? `<style>${deps.fontCss}</style>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${project.width}" height="${project.height}" viewBox="0 0 ${project.width} ${project.height}">\n  <title>${esc(project.name)}</title>\n  ${style}${defs.length ? `<defs>${defs.join("")}</defs>` : ""}\n  ${bg}\n  ${body}\n</svg>\n`;
}
