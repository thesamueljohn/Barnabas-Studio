"use client";

import { Clock, Cloud, Download, FileUp, FolderOpen, Save, SaveAll } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { COMMANDS, displayCombos, formatKeys, isMacPlatform } from "@/lib/editor/shortcuts";
import { getFileLinkRepository, getProjectRepository } from "@/lib/persistence";
import { useEditor, useEditorStore } from "./editor-context";

const find = (id: string) => COMMANDS.find((c) => c.id === id)!;

interface Recent {
  projectId: string;
  fileName: string;
  savedAt: number;
}

/** Native project files: save, save as, download a copy, open, and recently saved files. */
export function FileMenu() {
  const store = useEditorStore();
  const currentId = useEditor((s) => s.project.id);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<Recent[]>([]);
  const mac = isMacPlatform();

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      try {
        const links = await getFileLinkRepository().list(8);
        const existing = new Set((await getProjectRepository().list()).map((p) => p.id));
        if (alive) setRecent(links.filter((l) => existing.has(l.projectId) && l.projectId !== currentId).slice(0, 5));
      } catch {
        if (alive) setRecent([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, currentId]);

  const items = [
    { id: "save", icon: Save, label: "Save" },
    { id: "saveAs", icon: SaveAll, label: "Save as .tbcs file…" },
    { id: "exportTbcs", icon: Download, label: "Download a .tbcs copy" },
    { id: "openFile", icon: FolderOpen, label: "Open .tbcs file…" },
    { id: "syncCloud", icon: Cloud, label: "Sync with Google Drive" },
  ] as const;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger aria-label="File" className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="file-menu">
        <FileUp /> File
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {items.map(({ id, icon: Icon, label }) => {
          const c = find(id);
          const combo = c.chords.length ? formatKeys(displayCombos(c)[0]!, mac) : null;
          return (
            <DropdownMenuItem key={id} onClick={() => c.run(store)}>
              <Icon /> <span className="flex-1">{label}</span>
              {combo && <kbd className="text-xs text-muted-foreground">{combo}</kbd>}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-1.5 text-xs">
            <Clock className="size-3" aria-hidden /> Recently saved files
          </DropdownMenuLabel>
          {recent.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">None yet. Files you save with Save As appear here.</div>}
          {recent.map((r) => (
            <DropdownMenuItem key={r.projectId} onClick={() => router.push(`/design/${r.projectId}`)}>
              <span className="min-w-0 flex-1 truncate">{r.fileName}</span>
              <span className="text-xs text-muted-foreground">{new Date(r.savedAt).toLocaleDateString()}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
