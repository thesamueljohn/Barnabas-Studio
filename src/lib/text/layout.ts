import { resolveRun, type BaseStyle, type ResolvedStyle, type TextRun } from "./runs";

export interface Fragment {
  text: string;
  /** Left edge within the text box. */
  x: number;
  width: number;
  style: ResolvedStyle;
}

export interface Line {
  /** Top of the line box. */
  y: number;
  /** Width of the visible content (trailing spaces excluded). */
  width: number;
  fragments: Fragment[];
}

export interface Layout {
  lines: Line[];
  /** Total height: line count × line height (an empty text is one line). */
  height: number;
  lineHeight: number;
}

export interface LayoutOptions {
  width: number;
  fontSize: number;
  lineHeight: number;
  align: "left" | "center" | "right" | "justify";
  base: BaseStyle;
}

/** Width in px of `text` drawn with this weight/italic (letter spacing included by the caller). */
export type Measure = (text: string, style: { fontWeight: number; italic: boolean }) => number;

interface Piece {
  text: string;
  style: ResolvedStyle;
  width: number;
}
type Token = { kind: "space"; pieces: Piece[]; width: number } | { kind: "word"; pieces: Piece[]; width: number } | { kind: "newline" };

const sameStyle = (a: ResolvedStyle, b: ResolvedStyle) =>
  a.fontWeight === b.fontWeight && a.italic === b.italic && a.underline === b.underline && a.color === b.color && a.highlight === b.highlight;

/** Break runs into words (which may span runs), whitespace and hard newlines. */
function tokenize(runs: readonly TextRun[], base: BaseStyle, measure: Measure): Token[] {
  const tokens: Token[] = [];
  type Open = { kind: "word" | "space"; pieces: Piece[]; width: number };
  let current: Open | null = null;
  const push = (kind: "word" | "space", piece: Piece) => {
    if (current && current.kind === kind) {
      current.pieces.push(piece);
      current.width += piece.width;
    } else {
      const open: Open = { kind, pieces: [piece], width: piece.width };
      current = open;
      tokens.push(open);
    }
  };
  for (const run of runs) {
    const style = resolveRun(run, base);
    for (const part of run.text.split(/(\n|[^\S\n]+|[^\s]+)/)) {
      if (part === "") continue;
      if (part === "\n") {
        tokens.push({ kind: "newline" });
        current = null;
      } else {
        push(/^\s/.test(part) ? "space" : "word", { text: part, style, width: measure(part, style) });
      }
    }
  }
  return tokens;
}

/**
 * Greedy word wrap over styled runs, mirroring plain text: break at spaces, drop the spaces at a wrap, split a
 * word that is wider than the box by characters. Pure: all measuring goes through `measure`.
 */
export function layoutRuns(runs: readonly TextRun[], opts: LayoutOptions, measure: Measure): Layout {
  const lineHeight = opts.fontSize * opts.lineHeight;
  const lines: Fragment[][] = [[]];
  let lineWidth = 0;
  let visibleWidth = 0; // width up to the last non-space piece
  const widths: number[] = [];

  const finishLine = () => {
    widths.push(visibleWidth);
    lines.push([]);
    lineWidth = 0;
    visibleWidth = 0;
  };
  const add = (piece: Piece, isSpace: boolean) => {
    const line = lines[lines.length - 1]!;
    const last = line[line.length - 1];
    if (last && sameStyle(last.style, piece.style)) {
      last.text += piece.text;
      last.width += piece.width;
    } else line.push({ text: piece.text, x: lineWidth, width: piece.width, style: piece.style });
    lineWidth += piece.width;
    if (!isSpace) visibleWidth = lineWidth;
  };

  for (const token of tokenize(runs, opts.base, measure)) {
    if (token.kind === "newline") {
      finishLine();
      continue;
    }
    const lineIsEmpty = lines[lines.length - 1]!.length === 0;
    if (token.kind === "space") {
      if (!lineIsEmpty || lineWidth === 0) for (const p of token.pieces) add(p, true);
      continue;
    }
    if (lineWidth + token.width > opts.width && visibleWidth > 0) {
      // Wrap: spaces at the break are dropped by not starting the new line with them.
      lines[lines.length - 1] = trimTrailingSpaces(lines[lines.length - 1]!, measure);
      finishLine();
    }
    if (token.width <= opts.width) {
      for (const p of token.pieces) add(p, false);
      continue;
    }
    // A word wider than the box: place it character by character.
    for (const piece of token.pieces) {
      for (const ch of piece.text) {
        const w = measure(ch, piece.style);
        if (lineWidth + w > opts.width && visibleWidth > 0) finishLine();
        add({ text: ch, style: piece.style, width: w }, false);
      }
    }
  }
  widths.push(visibleWidth);

  const out: Line[] = lines.map((fragments, i) => {
    const width = widths[i] ?? 0;
    const shift = opts.align === "center" ? (opts.width - width) / 2 : opts.align === "right" ? opts.width - width : 0;
    return { y: i * lineHeight, width, fragments: fragments.map((f) => ({ ...f, x: f.x + shift })) };
  });
  return { lines: out, height: Math.max(1, out.length) * lineHeight, lineHeight };
}

function trimTrailingSpaces(fragments: Fragment[], measure: Measure): Fragment[] {
  const out = fragments.map((f) => ({ ...f }));
  while (out.length) {
    const last = out[out.length - 1]!;
    const trimmed = last.text.replace(/[^\S\n]+$/, "");
    if (trimmed === last.text) break;
    if (trimmed === "") out.pop();
    else {
      last.text = trimmed;
      last.width = measure(trimmed, last.style);
      break;
    }
  }
  return out;
}
