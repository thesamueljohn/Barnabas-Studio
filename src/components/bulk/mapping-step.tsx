"use client";

import { NativeSelect } from "@/components/editor/properties/fields";
import { setMapping, setNameColumn, unmappedVariables, type BulkJob } from "@/lib/bulk/job";
import { useBulkJob } from "@/lib/bulk/store";

const NONE = "";

export function MappingStep({ job, variables }: { job: BulkJob; variables: string[] }) {
  const update = useBulkJob((s) => s.update);
  const missing = unmappedVariables(job, variables);
  const used = new Set(Object.values(job.mapping).filter(Boolean));
  const spare = job.columns.filter((c) => !used.has(c));

  return (
    <div className="grid gap-4">
      <ul className="grid gap-2" data-testid="mapping">
        {variables.map((v) => (
          <li key={v} className="grid grid-cols-[1fr_auto_1.5fr] items-center gap-3">
            <code className="truncate rounded bg-muted px-2 py-1 text-sm">{`{{${v}}}`}</code>
            <span aria-hidden className="text-muted-foreground">
              ←
            </span>
            <NativeSelect label={`Column for ${v}`} value={job.mapping[v] ?? NONE} onChange={(c) => update(setMapping(v, c === NONE ? null : c))}>
              <option value={NONE}>Not mapped</option>
              {job.columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="unmapped-warning">
          {missing.map((m) => `{{${m}}}`).join(", ")} {missing.length === 1 ? "isn’t" : "aren’t"} mapped to a column, so {missing.length === 1 ? "it" : "they"} will be blank in every design.
        </p>
      )}
      {spare.length > 0 && <p className="text-xs text-muted-foreground">Unused columns: {spare.join(", ")}.</p>}
      <label className="grid max-w-sm gap-1.5 text-sm font-medium">
        Name exported files after
        <NativeSelect label="File name column" value={job.nameColumn ?? NONE} onChange={(c) => update(setNameColumn(c === NONE ? null : c))}>
          <option value={NONE}>Numbers only (001, 002…)</option>
          {job.columns.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
      </label>
    </div>
  );
}
