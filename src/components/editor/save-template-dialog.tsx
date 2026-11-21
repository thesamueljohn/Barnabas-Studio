"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutTemplate } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { renderProjectThumbnail } from "@/lib/export/thumbnails";
import { getProjectRepository, getThumbnailRepository } from "@/lib/persistence";
import { templateFromDesign } from "@/lib/templates/use";
import { useEditorStore } from "./editor-context";

/** Saves a copy of the current design as a reusable template. The open design is not changed. */
export function SaveTemplateDialog() {
  const store = useEditorStore();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  function onOpenChange(next: boolean) {
    if (next) setName(`${store.getState().project.name} template`);
    setOpen(next);
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const template = templateFromDesign(store.getState().project, trimmed);
      await getProjectRepository().create(template);
      try {
        await getThumbnailRepository().put(template.id, await renderProjectThumbnail(template));
      } catch {
        // The card falls back to an icon; saving the template itself succeeded.
      }
      setOpen(false);
      toast.success(`Saved “${trimmed}” as a template.`, { action: { label: "View templates", onClick: () => router.push("/templates") } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the template.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" aria-label="Save as template" />}>
        <LayoutTemplate /> <span className="hidden lg:inline">Save as template</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>Save as template</DialogTitle>
            <DialogDescription>Keeps a copy of every page. Later changes to this design won’t affect the template.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="template-name">Template name</Label>
            <Input id="template-name" value={name} maxLength={200} autoFocus onChange={(e) => setName(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!name.trim() || busy}>
              {busy ? "Saving…" : "Save template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
