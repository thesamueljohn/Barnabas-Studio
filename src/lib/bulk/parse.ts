import Papa from "papaparse";

export const MAX_ROWS = 500;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface ParsedTable {
  columns: string[];
  rows: Record<string, string>[];
  /** Non-fatal notes (skipped blank lines, truncation, ragged rows). */
  warnings: string[];
}

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

const asText = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** Trim, fill blanks with "Column N", and make duplicates unique (a, a → a, a 2). */
export function cleanHeaders(raw: readonly string[]): string[] {
  const used = new Set<string>();
  return raw.map((h, i) => {
    const base = h.replace(/^﻿/, "").trim() || `Column ${i + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function finish(columns: string[], rows: Record<string, string>[], warnings: string[]): ParsedTable {
  if (columns.length === 0) throw new ParseError("No columns found. The first row must be the column names.");
  if (rows.length === 0) throw new ParseError("No data rows found below the header.");
  if (rows.length > MAX_ROWS) {
    warnings.push(`Only the first ${MAX_ROWS} of ${rows.length} rows were kept.`);
    rows = rows.slice(0, MAX_ROWS);
  }
  return { columns, rows, warnings };
}

function parseJson(text: string): ParsedTable {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ParseError("That isn't valid JSON. Expected an array of objects, e.g. [{\"quote\": \"…\"}].");
  }
  if (!Array.isArray(data)) throw new ParseError("JSON must be an array of objects, e.g. [{\"quote\": \"…\"}].");
  const objects = data.filter((d): d is Record<string, unknown> => typeof d === "object" && d !== null && !Array.isArray(d));
  const warnings: string[] = [];
  if (objects.length !== data.length) warnings.push(`${data.length - objects.length} items that weren't objects were skipped.`);
  const keys: string[] = [];
  for (const o of objects) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
  const columns = cleanHeaders(keys);
  const rows = objects.map((o) => Object.fromEntries(keys.map((k, i) => [columns[i]!, asText(o[k])])));
  return finish(columns, rows, warnings);
}

function parseDelimited(text: string): ParsedTable {
  const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy", delimitersToGuess: [",", "\t", ";", "|"] });
  const warnings: string[] = [];
  const table = result.data;
  if (table.length === 0) throw new ParseError("Nothing to import.");
  const columns = cleanHeaders(table[0]!);
  let ragged = 0;
  const rows = table.slice(1).map((cells) => {
    if (cells.length !== columns.length) ragged++;
    return Object.fromEntries(columns.map((c, i) => [c, (cells[i] ?? "").trim()]));
  });
  if (ragged) warnings.push(`${ragged} row${ragged === 1 ? " has" : "s have"} a different number of cells than the header; missing cells are empty and extras are ignored.`);
  const quoteErrors = result.errors.filter((e) => e.type === "Quotes").length;
  if (quoteErrors) warnings.push("Some quoted cells look unbalanced. Check that quotes are closed.");
  return finish(columns, rows, warnings);
}

/** Parse pasted text or file contents: JSON (starts with `[`/`{`) or CSV/TSV with a header row. */
export function parseTable(input: string): ParsedTable {
  const text = input.replace(/^﻿/, "").trim();
  if (!text) throw new ParseError("Paste some data or choose a file first.");
  return /^[[{]/.test(text) ? parseJson(text) : parseDelimited(text);
}

/** A header-only CSV the user can fill in. */
export function csvTemplate(variables: readonly string[]): string {
  return Papa.unparse([variables]) + "\r\n";
}

/** Normalised key for matching variable names to column names: "Verse Ref" ≈ "verse_ref". */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Map each variable to the column with the same name (ignoring case/punctuation), or null. */
export function autoMap(variables: readonly string[], columns: readonly string[]): Record<string, string | null> {
  const mapping: Record<string, string | null> = {};
  const taken = new Set<string>();
  for (const v of variables) {
    const hit = columns.find((c) => !taken.has(c) && norm(c) === norm(v)) ?? null;
    if (hit) taken.add(hit);
    mapping[v] = hit;
  }
  return mapping;
}
