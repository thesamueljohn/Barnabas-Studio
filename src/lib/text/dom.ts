import { normalizeRuns, textOfRuns, type TextRun } from "./runs";

/**
 * Two-way bridge between runs and the editor's contenteditable DOM. The DOM is deliberately simple: one
 * `<span>` per run carrying `data-*` style attributes, `<br>` for hard line breaks, and an ignored sentinel
 * `<br data-sentinel>` when the text ends with a line break (browsers collapse a final lone <br>).
 */
const ATTR = { fontWeight: "data-w", italic: "data-i", underline: "data-u", color: "data-c", highlight: "data-h" } as const;

export function runsToDom(root: HTMLElement, runs: readonly TextRun[], cssFor: (run: TextRun) => string): void {
  root.replaceChildren();
  const doc = root.ownerDocument;
  for (const run of runs) {
    const parts = run.text.split("\n");
    const tag = (el: HTMLElement) => {
      if (run.fontWeight !== undefined) el.setAttribute(ATTR.fontWeight, String(run.fontWeight));
      if (run.italic !== undefined) el.setAttribute(ATTR.italic, run.italic ? "1" : "0");
      if (run.underline !== undefined) el.setAttribute(ATTR.underline, run.underline ? "1" : "0");
      if (run.color) el.setAttribute(ATTR.color, run.color);
      if (run.highlight) el.setAttribute(ATTR.highlight, run.highlight);
      return el;
    };
    parts.forEach((part, i) => {
      if (part !== "") {
        const span = tag(doc.createElement("span"));
        span.textContent = part;
        span.setAttribute("style", cssFor(run));
        root.appendChild(span);
      }
      // A line break belongs to the run it ends, so styled runs stay one run when read back.
      if (i < parts.length - 1) root.appendChild(tag(doc.createElement("br")));
    });
  }
  ensureSentinel(root);
}

/** A trailing line break needs one more <br> to be visible as an (empty) last line. */
export function ensureSentinel(root: HTMLElement): void {
  root.querySelectorAll("br[data-sentinel]").forEach((b) => b.remove());
  const last = root.lastChild;
  if (last && last.nodeName === "BR") {
    const s = root.ownerDocument.createElement("br");
    s.setAttribute("data-sentinel", "");
    root.appendChild(s);
  }
}

function styleOf(node: Node, root: HTMLElement): Partial<TextRun> {
  const style: Partial<TextRun> = {};
  // A <br> carries its own style attributes; text nodes inherit from their ancestors.
  for (let el: Node | null = node.nodeName === "BR" ? node : node.parentNode; el && el !== root; el = el.parentNode) {
    if (!(el instanceof HTMLElement)) continue;
    // The nearest span wins, like CSS inheritance.
    const w = el.getAttribute(ATTR.fontWeight);
    const i = el.getAttribute(ATTR.italic);
    const u = el.getAttribute(ATTR.underline);
    const c = el.getAttribute(ATTR.color);
    const h = el.getAttribute(ATTR.highlight);
    if (style.fontWeight === undefined && w !== null && !Number.isNaN(Number(w))) style.fontWeight = Number(w);
    if (style.italic === undefined && i !== null) style.italic = i === "1";
    if (style.underline === undefined && u !== null) style.underline = u === "1";
    if (style.color === undefined && c) style.color = c;
    if (style.highlight === undefined && h) style.highlight = h;
  }
  return style;
}

const isBlock = (n: Node) => n instanceof HTMLElement && /^(DIV|P|LI)$/.test(n.tagName);

/** Read the DOM back into text + runs (normalised). Tolerates what browsers insert (divs, nbsp, stray nodes). */
export function domToRuns(root: HTMLElement): { text: string; runs: TextRun[] } {
  const out: TextRun[] = [];
  let atLineStart = true;
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent ?? "").replace(/\u00a0/g, " ").replace(/[\u200b\ufeff]/g, "");
        if (text) {
          out.push({ text, ...styleOf(child, root) });
          atLineStart = false;
        }
      } else if (child.nodeName === "BR") {
        if (!(child as HTMLElement).hasAttribute("data-sentinel")) {
          out.push({ text: "\n", ...styleOf(child, root) });
          atLineStart = true;
        }
      } else if (child instanceof HTMLElement) {
        if (isBlock(child) && !atLineStart) {
          out.push({ text: "\n" });
          atLineStart = true;
        }
        walk(child);
      }
    }
  };
  walk(root);
  const runs = normalizeRuns(out);
  return { text: textOfRuns(runs), runs };
}

// ---- selection <-> character offsets -------------------------------------------------------------

/** Character offset of (node, offset) within the editor's text (a <br> counts as one "\n"). */
export function offsetOf(root: HTMLElement, node: Node, nodeOffset: number): number {
  let count = 0;
  let found = false;
  const walk = (n: Node) => {
    if (found) return;
    if (n === node) {
      if (n.nodeType === Node.TEXT_NODE) count += nodeOffset;
      else for (let i = 0; i < nodeOffset; i++) count += lengthOf(n.childNodes[i]!);
      found = true;
      return;
    }
    if (n.nodeType === Node.TEXT_NODE) count += (n.textContent ?? "").replace(/[\u200b\ufeff]/g, "").length;
    else if (n.nodeName === "BR") count += (n as HTMLElement).hasAttribute("data-sentinel") ? 0 : 1;
    else for (const c of Array.from(n.childNodes)) walk(c);
  };
  walk(root);
  return count;
}

function lengthOf(n: Node): number {
  if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replace(/[\u200b\ufeff]/g, "").length;
  if (n.nodeName === "BR") return (n as HTMLElement).hasAttribute("data-sentinel") ? 0 : 1;
  return Array.from(n.childNodes).reduce((s, c) => s + lengthOf(c), 0);
}

/** Current selection as [start, end] character offsets, or null if it isn't inside `root`. */
export function getSelectionOffsets(root: HTMLElement): [number, number] | null {
  const sel = root.ownerDocument.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const r = sel.getRangeAt(0);
  if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;
  return [offsetOf(root, r.startContainer, r.startOffset), offsetOf(root, r.endContainer, r.endOffset)];
}

/** Place the selection at character offsets (clamped). */
export function setSelectionOffsets(root: HTMLElement, start: number, end: number): void {
  const doc = root.ownerDocument;
  const locate = (target: number): [Node, number] => {
    let remaining = target;
    let result: [Node, number] | null = null;
    const walk = (n: Node) => {
      if (result) return;
      if (n.nodeType === Node.TEXT_NODE) {
        const len = (n.textContent ?? "").length;
        if (remaining <= len) result = [n, remaining];
        else remaining -= len;
      } else if (n.nodeName === "BR") {
        if ((n as HTMLElement).hasAttribute("data-sentinel")) return;
        if (remaining === 0) result = [n.parentNode!, Array.from(n.parentNode!.childNodes).indexOf(n as ChildNode)];
        else remaining -= 1;
      } else for (const c of Array.from(n.childNodes)) walk(c);
    };
    walk(root);
    return result ?? [root, root.childNodes.length];
  };
  const range = doc.createRange();
  const [sn, so] = locate(Math.max(0, start));
  const [en, eo] = locate(Math.max(0, end));
  range.setStart(sn, so);
  range.setEnd(en, eo);
  const sel = doc.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}
