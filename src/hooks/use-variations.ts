"use client";

import { useEffect, useMemo, useState } from "react";
import { generateVariation } from "@/lib/bulk/generate";
import type { FitIssue } from "@/lib/bulk/fit";
import { emptyVariables, valuesForRow, type BulkJob, type BulkRow } from "@/lib/bulk/job";
import { measureTextHeight, prepareFonts } from "@/lib/bulk/measure";
import { findVariables } from "@/lib/bulk/variables";
import type { Project } from "@/lib/document/schema";

export interface VariationInfo {
  row: BulkRow;
  /** 0-based position among all rows. */
  index: number;
  values: Record<string, string>;
  project: Project;
  issues: FitIssue[];
  /** Variables that are blank for this row. */
  empty: string[];
  skipped: boolean;
}

/**
 * Every row of the job filled into the template, with fit issues. Waits for the template's fonts so
 * text is measured with real metrics. Recomputed only when the rows, mapping, edits or template change.
 */
export function useVariations(job: BulkJob | null, source: Project | null): { ready: boolean; variables: string[]; items: VariationInfo[] } {
  const [fontsFor, setFontsFor] = useState<Project | null>(null);
  const variables = useMemo(() => (source ? findVariables(source).map((v) => v.name) : []), [source]);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    void prepareFonts(source).then(() => !cancelled && setFontsFor(source));
    return () => {
      cancelled = true;
    };
  }, [source]);

  const ready = Boolean(source && fontsFor === source);
  const rows = job?.rows;
  const mapping = job?.mapping;
  const overrides = job?.overrides;

  const generated = useMemo(() => {
    if (!ready || !source || !job) return [];
    return job.rows.map((row, index) => {
      const values = valuesForRow(job, row, variables);
      const { project, issues } = generateVariation(source, values, measureTextHeight);
      return { row, index, values, project, issues, empty: emptyVariables(values) };
    });
    // job fields that affect output are listed explicitly; skipped/name changes shouldn't regenerate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, source, variables, rows, mapping, overrides]);

  const skipped = job?.skipped;
  const items = useMemo(() => {
    const skip = new Set(skipped ?? []);
    return generated.map((g) => ({ ...g, skipped: skip.has(g.row.id) }));
  }, [generated, skipped]);

  return { ready, variables, items };
}
