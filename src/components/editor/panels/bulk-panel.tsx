"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { startBulkJob } from "@/components/bulk/bulk-home";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findVariables, variableToken } from "@/lib/bulk/variables";
import { createTextElement } from "@/lib/document/elements";
import { addElements } from "@/lib/editor/actions";
import { useEditor, useEditorStore } from "../editor-context";

export function BulkPanel() {
  const store = useEditorStore();
  const router = useRouter();
  const project = useEditor((s) => s.project);
  const variables = useMemo(() => findVariables(project), [project]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const token = variableToken(name);

  function addVariable() {
    if (!token) return;
    const el = createTextElement("body", project);
    addElements(store, [{ ...el, name: `Variable ${name.trim()}`, text: token }]);
    setName("");
  }

  async function start() {
    setBusy(true);
    try {
      await store.getState().flush(); // the job reads the saved design
      router.push(`/bulk/${await startBulkJob(project.id, `${project.name} batch`)}`);
    } catch (e) {
      setBusy(false);
      toast.error(e instanceof Error ? e.message : "Couldn’t create the bulk job.");
    }
  }

  return (
    <div className="grid gap-5">
      <p className="text-xs text-muted-foreground">
        Type a placeholder such as <code className="rounded bg-muted px-1">{"{{quote}}"}</code> into any text. In a bulk job, each row of your spreadsheet fills it in.
      </p>

      <section className="grid gap-2" aria-label="Variables in this design">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">In this design</h3>
        {variables.length === 0 ? (
          <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">No variables yet.</p>
        ) : (
          <ul className="grid gap-1.5" data-testid="panel-variables">
            {variables.map((v) => (
              <li key={v.name} className="flex items-center justify-between rounded-lg border px-3 py-1.5 text-sm">
                <code>{`{{${v.name}}}`}</code>
                <span className="text-xs text-muted-foreground">
                  {v.layers} layer{v.layers === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addVariable();
        }}
      >
        <Input aria-label="Variable name" placeholder="Variable name, e.g. quote" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="outline" size="sm" disabled={!token}>
          Add {token ?? "variable"} as text
        </Button>
        {name.trim() !== "" && !token && <p className="text-[11px] text-destructive">Use letters, digits, _ or -, starting with a letter.</p>}
      </form>

      <Button onClick={() => void start()} disabled={busy || variables.length === 0}>
        Create bulk job from this design
      </Button>
      {variables.length === 0 && <p className="text-[11px] text-muted-foreground">Add at least one variable first.</p>}
      <Link href="/bulk" className={buttonVariants({ variant: "outline", size: "sm" })}>
        All bulk jobs
      </Link>
    </div>
  );
}
