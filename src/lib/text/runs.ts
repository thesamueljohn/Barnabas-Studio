/**
 * Rich text as "runs": consecutive pieces of text that can each override the element's weight, italic,
 * underline and colour, or carry a highlight. `TextElement.text` always holds the same characters joined, so
 * everything that only needs plain text (search, layer names, bulk variables) keeps working.
 *
 * A run only stores what differs from the element's own style; no overrides at all means "plain".
 */
export interface TextRun {
  text: string;
  fontWeight?: number;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  /** Background highlight colour behind the run. */
  highlight?: string;
}

export type RunStyle = Omit<TextRun, "text">;
/** `null` clears an override (the run goes back to the element's own value). */
export type RunPatch = { [K in keyof RunStyle]?: RunStyle[K] | null };

export interface BaseStyle {
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  color: string;
}

export type ResolvedStyle = BaseStyle & { highlight?: string };

const STYLE_KEYS = ["fontWeight", "italic", "underline", "color", "highlight"] as const;

export const textOfRuns = (runs: readonly TextRun[]): string => runs.map((r) => r.text).join("");

/** The element's runs if they are usable (non-empty pieces that spell exactly `text`); otherwise null → render plain. */
export function runsOf(el: { text: string; runs?: readonly TextRun[] }): readonly TextRun[] | null {
  const runs = el.runs;
  if (!runs || runs.length === 0) return null;
  if (runs.some((r) => r.text === "")) return null;
  return textOfRuns(runs) === el.text ? runs : null;
}

const sameStyle = (a: TextRun, b: TextRun) => STYLE_KEYS.every((k) => a[k] === b[k]);

const styleOnly = (r: TextRun): RunStyle => {
  const out: RunStyle = {};
  for (const k of STYLE_KEYS) if (r[k] !== undefined) (out as Record<string, unknown>)[k] = r[k];
  return out;
};

/** Drop empty pieces, strip undefined keys, merge neighbours with identical style. */
export function normalizeRuns(runs: readonly TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (r.text === "") continue;
    const clean: TextRun = { text: r.text, ...styleOnly(r) };
    const last = out[out.length - 1];
    if (last && sameStyle(last, clean)) last.text += clean.text;
    else out.push(clean);
  }
  return out;
}

/** True when no run carries any override, so the element can drop `runs` and render as plain text. */
export const isPlain = (runs: readonly TextRun[]): boolean => runs.every((r) => STYLE_KEYS.every((k) => r[k] === undefined));

/** Split so that `offset` is a run boundary. Returns the index of the run starting at `offset`. */
function splitAt(runs: TextRun[], offset: number): number {
  let pos = 0;
  for (let i = 0; i < runs.length; i++) {
    const len = runs[i]!.text.length;
    if (offset === pos) return i;
    if (offset < pos + len) {
      const r = runs[i]!;
      const cut = offset - pos;
      runs.splice(i, 1, { ...r, text: r.text.slice(0, cut) }, { ...r, text: r.text.slice(cut) });
      return i + 1;
    }
    pos += len;
  }
  return runs.length;
}

/**
 * Apply style overrides to characters [start, end). Offsets are clamped; an empty range changes nothing.
 * Returns new runs, normalised; the input is untouched.
 */
export function applyStyle(runs: readonly TextRun[], start: number, end: number, patch: RunPatch): TextRun[] {
  const total = textOfRuns(runs).length;
  const a = Math.max(0, Math.min(total, Math.min(start, end)));
  const b = Math.max(0, Math.min(total, Math.max(start, end)));
  if (a === b) return normalizeRuns(runs);
  const work = runs.map((r) => ({ ...r }));
  const from = splitAt(work, a);
  const to = splitAt(work, b);
  for (let i = from; i < to; i++) {
    const r = work[i]!;
    for (const k of STYLE_KEYS) {
      if (!(k in patch)) continue;
      const v = patch[k];
      if (v === null || v === undefined) delete (r as Record<string, unknown>)[k];
      else (r as Record<string, unknown>)[k] = v;
    }
  }
  return normalizeRuns(work);
}

export const resolveRun = (run: TextRun, base: BaseStyle): ResolvedStyle => ({
  fontWeight: run.fontWeight ?? base.fontWeight,
  italic: run.italic ?? base.italic,
  underline: run.underline ?? base.underline,
  color: run.color ?? base.color,
  ...(run.highlight ? { highlight: run.highlight } : {}),
});

/**
 * The effective value of one property across [start, end): the value if every character agrees, otherwise
 * "mixed". Used for toolbar state (is the selection bold?).
 */
export function valueOver<K extends keyof ResolvedStyle>(runs: readonly TextRun[], start: number, end: number, base: BaseStyle, key: K): ResolvedStyle[K] | "mixed" | undefined {
  const a = Math.min(start, end);
  const b = Math.max(start, end);
  let pos = 0;
  let seen = false;
  let value: ResolvedStyle[K] | undefined;
  for (const r of runs) {
    const next = pos + r.text.length;
    // A caret (a === b) looks at the character before it, like typing would.
    const overlaps = a === b ? pos < a && a <= next : next > a && pos < b;
    if (overlaps) {
      const v = resolveRun(r, base)[key];
      if (!seen) {
        value = v;
        seen = true;
      } else if (v !== value) return "mixed";
    }
    pos = next;
  }
  return value;
}

/**
 * Replace every match of `pattern` in the joined text. The replacement takes the style of the run where the
 * match starts, so `{{quote}}` keeps whatever emphasis it had even when it spans two runs.
 */
export function replaceInRuns(runs: readonly TextRun[], pattern: RegExp, replacement: (match: RegExpMatchArray) => string): TextRun[] {
  const text = textOfRuns(runs);
  const styleAtChar: RunStyle[] = [];
  for (const r of runs) for (let i = 0; i < r.text.length; i++) styleAtChar.push(styleOnly(r));
  const out: TextRun[] = [];
  let last = 0;
  const flushPlain = (from: number, to: number) => {
    for (let i = from; i < to; i++) out.push({ text: text[i]!, ...styleAtChar[i] });
  };
  const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    flushPlain(last, at);
    const rep = replacement(m);
    if (rep) out.push({ text: rep, ...(styleAtChar[at] ?? {}) });
    last = at + m[0].length;
  }
  flushPlain(last, text.length);
  return normalizeRuns(out);
}
