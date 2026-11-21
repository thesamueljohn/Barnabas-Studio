import { z } from "zod";
import { newId } from "@/lib/document/factories";
import { autoMap, MAX_ROWS, type ParsedTable } from "./parse";

/**
 * A bulk job: which design is the template, the imported rows, how columns map to `{{variables}}`,
 * and per-variation edits. Persisted so work survives a refresh; the design is referenced, not copied.
 */
const rowSchema = z.object({ id: z.string().min(1), cells: z.record(z.string(), z.string()) });

export const bulkJobSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  sourceProjectId: z.string().min(1),
  columns: z.array(z.string()),
  rows: z.array(rowSchema).max(MAX_ROWS),
  /** variable name → column name (null = not mapped) */
  mapping: z.record(z.string(), z.string().nullable()),
  /** Column used to name exported files, or null for numbered names. */
  nameColumn: z.string().nullable(),
  /** rowId → variable → edited value (overrides the imported cell). */
  overrides: z.record(z.string(), z.record(z.string(), z.string())),
  skipped: z.array(z.string()),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export type BulkRow = z.infer<typeof rowSchema>;
export type BulkJob = z.infer<typeof bulkJobSchema>;

export class BulkJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BulkJobError";
  }
}

export function parseBulkJob(doc: unknown): BulkJob {
  const r = bulkJobSchema.safeParse(doc);
  if (!r.success) throw new BulkJobError("This bulk job’s saved data couldn’t be read.");
  return r.data;
}

export function createBulkJob(input: { name: string; sourceProjectId: string; now?: number }): BulkJob {
  const now = input.now ?? Date.now();
  return {
    id: newId(),
    name: input.name.trim() || "Untitled bulk job",
    sourceProjectId: input.sourceProjectId,
    columns: [],
    rows: [],
    mapping: {},
    nameColumn: null,
    overrides: {},
    skipped: [],
    createdAt: now,
    updatedAt: now,
  };
}

const withoutKey = <T,>(o: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

export type JobCommand = (job: BulkJob) => BulkJob;

export const renameJob =
  (name: string): JobCommand =>
  (job) => (name.trim() && name.trim() !== job.name ? { ...job, name: name.trim().slice(0, 200) } : job);

/** Replace the data. Mapping is re-guessed for the current variables; edits and skips belong to old rows, so they reset. */
export const setData =
  (table: ParsedTable, variables: readonly string[]): JobCommand =>
  (job) => ({
    ...job,
    columns: table.columns,
    rows: table.rows.map((cells) => ({ id: newId(), cells })),
    mapping: autoMap(variables, table.columns),
    nameColumn: null,
    overrides: {},
    skipped: [],
  });

export const clearData: JobCommand = (job) => ({ ...job, columns: [], rows: [], mapping: {}, nameColumn: null, overrides: {}, skipped: [] });

export const setMapping =
  (variable: string, column: string | null): JobCommand =>
  (job) => (job.mapping[variable] === column ? job : { ...job, mapping: { ...job.mapping, [variable]: column } });

/** Keep the mapping in step with the variables the design uses now (new ones auto-matched, removed ones dropped). */
export const syncVariables =
  (variables: readonly string[]): JobCommand =>
  (job) => {
    const names = new Set(variables);
    const known = Object.keys(job.mapping);
    const same = known.length === variables.length && known.every((k) => names.has(k));
    if (same) return job;
    const guess = autoMap(variables, job.columns);
    return { ...job, mapping: Object.fromEntries(variables.map((v) => [v, v in job.mapping ? job.mapping[v]! : guess[v]!])) };
  };

export const setNameColumn =
  (column: string | null): JobCommand =>
  (job) => (job.nameColumn === column ? job : { ...job, nameColumn: column });

export const setOverride =
  (rowId: string, variable: string, value: string): JobCommand =>
  (job) => {
    if (!job.rows.some((r) => r.id === rowId)) return job;
    return { ...job, overrides: { ...job.overrides, [rowId]: { ...job.overrides[rowId], [variable]: value } } };
  };

export const clearOverrides =
  (rowId: string): JobCommand =>
  (job) => {
    if (!(rowId in job.overrides)) return job;
    return { ...job, overrides: withoutKey(job.overrides, rowId) };
  };

export const toggleSkipped =
  (rowId: string): JobCommand =>
  (job) => ({ ...job, skipped: job.skipped.includes(rowId) ? job.skipped.filter((id) => id !== rowId) : [...job.skipped, rowId] });

export const removeRow =
  (rowId: string): JobCommand =>
  (job) => {
    return { ...job, rows: job.rows.filter((r) => r.id !== rowId), overrides: withoutKey(job.overrides, rowId), skipped: job.skipped.filter((id) => id !== rowId) };
  };

/** Values for one row: an edit wins over the imported cell; unmapped variables are empty. */
export function valuesForRow(job: BulkJob, row: BulkRow, variables: readonly string[]): Record<string, string> {
  const edits = job.overrides[row.id];
  const out: Record<string, string> = {};
  for (const v of variables) {
    const column = job.mapping[v] ?? null;
    out[v] = edits && v in edits ? edits[v]! : column ? (row.cells[column] ?? "") : "";
  }
  return out;
}

/** Variables with no column mapped: every variation would have them blank. */
export const unmappedVariables = (job: BulkJob, variables: readonly string[]) => variables.filter((v) => !job.mapping[v]);

/** Variables that are blank for this row (after edits). */
export const emptyVariables = (values: Readonly<Record<string, string>>) => Object.keys(values).filter((k) => !values[k]!.trim());

/** Stable signature of what a variation depends on; changes when its preview must be redrawn. */
export const variationSignature = (values: Readonly<Record<string, string>>, sourceStamp: number) => `${sourceStamp}:${JSON.stringify(values)}`;
