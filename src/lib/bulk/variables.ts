import type { Project } from "@/lib/document/schema";
import { isPlain, replaceInRuns, runsOf, textOfRuns, type TextRun } from "@/lib/text/runs";

/** `{{name}}` placeholders inside text. Names are letters, digits, `_` or `-`, starting with a letter or `_`. */
const TOKEN = /\{\{\s*([A-Za-z_][\w-]*)\s*\}\}/g;

export interface VariableUse {
  name: string;
  /** Number of text layers containing it. */
  layers: number;
}

/** Variables used by text layers in the design, in order of first appearance. */
export function findVariables(project: Project): VariableUse[] {
  const uses = new Map<string, number>();
  for (const page of project.pages) {
    for (const el of page.elements) {
      if (el.type !== "text") continue;
      const seen = new Set<string>();
      for (const m of el.text.matchAll(TOKEN)) seen.add(m[1]!);
      for (const name of seen) uses.set(name, (uses.get(name) ?? 0) + 1);
    }
  }
  return [...uses].map(([name, layers]) => ({ name, layers }));
}

/** Replace every placeholder; names missing from `values` become empty text. */
export function fillText(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(TOKEN, (_all, name: string) => values[name] ?? "");
}

/** Fill placeholders in a text element, keeping partial styling: each value takes the style of its placeholder. */
export function fillTextElement<T extends { text: string; runs?: TextRun[] }>(el: T, values: Readonly<Record<string, string>>): T {
  const runs = runsOf(el);
  if (!runs) return { ...el, text: fillText(el.text, values), runs: undefined };
  const filled = replaceInRuns(runs, TOKEN, (m) => values[m[1]!] ?? "");
  const text = textOfRuns(filled);
  return { ...el, text, runs: isPlain(filled) || filled.length === 0 ? undefined : filled };
}

export const hasVariables = (text: string): boolean => {
  TOKEN.lastIndex = 0;
  return TOKEN.test(text);
};

/** `{{name}}` for a valid name, or null. */
export function variableToken(name: string): string | null {
  const trimmed = name.trim();
  return /^[A-Za-z_][\w-]*$/.test(trimmed) ? `{{${trimmed}}}` : null;
}
