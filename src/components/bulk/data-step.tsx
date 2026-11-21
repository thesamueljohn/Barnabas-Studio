"use client";

import { useRef, useState } from "react";
import { Download, FileUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clearData, setData, type BulkJob } from "@/lib/bulk/job";
import { csvTemplate, MAX_FILE_BYTES, MAX_ROWS, ParseError, parseTable } from "@/lib/bulk/parse";
import { useBulkJob } from "@/lib/bulk/store";
import { downloadBlob } from "@/lib/export/download";

export function DataStep({ job, variables }: { job: BulkJob; variables: string[] }) {
  const update = useBulkJob((s) => s.update);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const hasData = job.rows.length > 0;
  const hasEdits = Object.keys(job.overrides).length > 0 || job.skipped.length > 0;

  function importText(raw: string) {
    try {
      const table = parseTable(raw);
      if (hasData && hasEdits && !window.confirm("Importing replaces the current rows and any per-variation edits. Continue?")) return;
      update(setData(table, variables));
      setWarnings(table.warnings);
      setError(null);
      setText("");
      toast.success(`Imported ${table.rows.length} row${table.rows.length === 1 ? "" : "s"}.`);
    } catch (e) {
      setError(e instanceof ParseError ? e.message : "Couldn’t read that data.");
      setWarnings([]);
    }
  }

  async function importFile(file: File) {
    if (file.size > MAX_FILE_BYTES) return setError(`“${file.name}” is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`);
    try {
      importText(await file.text());
    } catch {
      setError(`Couldn’t read “${file.name}”.`);
    }
  }

  return (
    <div className="grid gap-4">
      {hasData && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm" data-testid="data-summary">
          <span>
            <strong>{job.rows.length}</strong> row{job.rows.length === 1 ? "" : "s"} · columns: {job.columns.join(", ")}
          </span>
          <Button variant="ghost" size="sm" onClick={() => update(clearData)}>
            <Trash2 /> Clear data
          </Button>
        </div>
      )}
      <label className="grid gap-1.5 text-sm font-medium">
        {hasData ? "Replace with new data" : "Paste your data"}
        <textarea
          aria-label="Paste data"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          spellCheck={false}
          placeholder={`${variables.length ? variables.join(",") : "quote,author"}\n"Grace and peace to you",Paul\n…`}
          className="rounded-lg border border-input bg-transparent p-2.5 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => importText(text)} disabled={!text.trim()}>
          Import pasted data
        </Button>
        <input
          ref={fileInput}
          type="file"
          hidden
          accept=".csv,.tsv,.txt,.json,text/csv,text/plain,application/json"
          data-testid="data-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
        <Button variant="outline" onClick={() => fileInput.current?.click()}>
          <FileUp /> Choose a file
        </Button>
        <Button
          variant="ghost"
          disabled={variables.length === 0}
          onClick={() => downloadBlob(new Blob([csvTemplate(variables)], { type: "text/csv" }), "bulk-template.csv")}
        >
          <Download /> CSV template
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        CSV, TSV or JSON (an array of objects). The first row is the column names. Up to {MAX_ROWS} rows. Everything is read in your browser; nothing is uploaded.
      </p>
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc rounded-lg bg-amber-50 p-3 pl-7 text-sm text-amber-900" data-testid="import-warnings">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
