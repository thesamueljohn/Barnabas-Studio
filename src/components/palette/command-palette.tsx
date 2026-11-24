"use client";

import { openFromPicker } from "@/lib/tbcs/actions";
import { useFontLibrary } from "@/components/fonts/font-library-store";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useActiveEditor } from "@/lib/editor/active";
import { useAppearance } from "@/components/appearance/appearance-store";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CANVAS_PRESETS } from "@/lib/document/presets";
import { createProject } from "@/lib/document/factories";
import { COMMANDS, displayCombos, formatKeys, isMacPlatform } from "@/lib/editor/shortcuts";
import { rank } from "@/lib/palette/rank";
import { getProjectRepository, type ProjectListItem } from "@/lib/persistence";
import { STARTER_TEMPLATES } from "@/lib/templates/starters";
import { designFromStarter } from "@/lib/templates/use";
import { useWorkspace } from "@/lib/workspace/store";
import { cn } from "@/lib/utils";
import { usePalette } from "./palette-store";
import { useInstall } from "@/components/pwa/install-store";

interface Item {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  hint?: string;
  /** When set, the item is shown but can't run, and this says why (no fake commands). */
  disabled?: string;
  run: () => void | Promise<void>;
}


/**
 * Searchable command palette (Ctrl/Cmd+K). In the editor it also lists every editor command from the shared
 * registry, so a command added there appears here with its shortcut and nothing is implemented twice.
 */
export function CommandPalette() {
  const open = usePalette((s) => s.open);
  const setOpen = usePalette((s) => s.setOpen);

  // Ctrl/Cmd+K toggles it. Not while typing in rich text (a contenteditable); ordinary fields are fine.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "k") return;
      if (e.target instanceof HTMLElement && e.target.isContentEditable) return;
      e.preventDefault();
      usePalette.getState().toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false} className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl" data-testid="command-palette">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">Type to search commands, designs and templates. Use the arrow keys and Enter.</DialogDescription>
        <PaletteBody close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ close }: { close: () => void }) {
  const router = useRouter();
  const editor = useActiveEditor((s) => s.store);
  const resolved = useAppearance((s) => s.resolved);
  const density = useAppearance((s) => s.density);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const mac = isMacPlatform();
  const installable = useInstall((s) => s.state === "available");

  useEffect(() => {
    let cancelled = false;
    getProjectRepository().list().then((l) => !cancelled && setProjects(l.slice(0, 40))).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => router.push(href);
    const create = (p: (typeof CANVAS_PRESETS)[number]) => async () => {
      const project = await getProjectRepository().create(createProject({ name: p.kind === "carousel" ? "Untitled carousel" : "Untitled design", kind: p.kind, width: p.width, height: p.height }));
      router.push(`/design/${project.id}`);
    };
    const list: Item[] = [];

    if (editor) {
      const st = () => editor.getState();
      list.push(
        { id: "export", group: "File", label: "Export…", keywords: "download png jpeg webp svg pdf zip", run: () => st().setExportOpen(true) },
        { id: "layers", group: "View", label: "Show layers", keywords: "panel inspector", run: () => { useWorkspace.setState({ rightOpen: true }); st().setInspectorTab("layers"); } },
        { id: "shortcuts", group: "Help", label: "Show keyboard shortcuts", keywords: "keys help", hint: "?", run: () => st().setShortcutsOpen(true) },
      );
      for (const c of COMMANDS) {
        if (c.id === "help") continue;
        list.push({ id: `cmd-${c.id}`, group: c.group, label: c.label, hint: c.chords.length ? displayCombos(c).map((x) => formatKeys(x, mac)).join(" / ") : undefined, run: () => c.run(editor) });
      }
    }

    for (const p of CANVAS_PRESETS) list.push({ id: `new-${p.id}`, group: "Create", label: `New design: ${p.label}`, keywords: `${p.hint} create blank`, run: create(p) });
    for (const t of STARTER_TEMPLATES) {
      list.push({
        id: `tpl-${t.id}`,
        group: "Templates",
        label: `Use template: ${t.name}`,
        keywords: `${t.category} template`,
        run: async () => {
          const project = await getProjectRepository().create(designFromStarter(t));
          router.push(`/design/${project.id}`);
        },
      });
    }
    list.push(
      { id: "go-templates", group: "Go to", label: "Browse templates", keywords: "search gallery", run: go("/templates") },
      { id: "go-dashboard", group: "Go to", label: "Dashboard", keywords: "home projects designs", run: go("/") },
      { id: "go-bulk", group: "Go to", label: "Bulk create", run: go("/bulk") },
      { id: "go-brand", group: "Go to", label: "Brand Kit", run: go("/brand") },
      { id: "go-settings", group: "Settings", label: "Open settings", run: go("/settings/appearance") },
      { id: "go-appearance", group: "Settings", label: "Appearance settings", keywords: "theme accent density", run: go("/settings/appearance") },
      { id: "go-storage", group: "Settings", label: "Storage settings", keywords: "space usage persistent", run: go("/settings/storage") },
      { id: "theme-toggle", group: "Settings", label: resolved === "dark" ? "Switch to light theme" : "Switch to dark theme", keywords: "toggle theme dark light mode", run: () => useAppearance.getState().update({ theme: resolved === "dark" ? "light" : "dark" }) },
      { id: "theme-system", group: "Settings", label: "Use system theme", run: () => useAppearance.getState().update({ theme: "system" }) },
      { id: "density", group: "Settings", label: density === "compact" ? "Use comfortable density" : "Use compact density", keywords: "spacing size", run: () => useAppearance.getState().update({ density: density === "compact" ? "comfortable" : "compact" }) },
      ...(editor ? [] : [{ id: "open-tbcs", group: "File", label: "Open .tbcs file…", keywords: "project import open file", run: () => void openFromPicker() }]),
      { id: "go-cloud", group: "Settings", label: "Google Drive and cloud backup", keywords: "connect cloud backup storage sync drive", run: go("/settings/storage") },
      ...(installable ? [{ id: "install-app", group: "Settings", label: "Install Barnabas Studio as an app", keywords: "desktop pwa install app window", run: () => void useInstall.getState().install() }] : []),
      { id: "go-app", group: "Settings", label: "Desktop app settings", keywords: "install pwa", run: go("/settings/app") },
      editor
        ? { id: "publish", group: "File", label: "Send to Publishing Desk…", keywords: "social postiz publish schedule post instagram", run: () => editor.getState().setPublishOpen(true) }
        : { id: "publish", group: "File", label: "Publishing Desk", keywords: "social postiz publish schedule post history", run: go("/publish") },
      { id: "fonts", group: "Fonts", label: "Open font library", keywords: "google fonts typography install", run: () => useFontLibrary.getState().show() },
      { id: "go-fonts", group: "Settings", label: "Font settings", keywords: "installed google fonts remove", run: go("/settings/fonts") },
    );
    for (const p of projects) list.push({ id: `open-${p.id}`, group: "Open project", label: `Open: ${p.name}`, keywords: `${p.width}x${p.height} ${p.kind}`, run: go(`/design/${p.id}`) });
    return list;
  }, [editor, router, resolved, density, projects, mac, installable]);

  const results = useMemo(() => rank(items, query).slice(0, 60), [items, query]);
  const safeActive = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [safeActive, results]);

  async function run(item: Item | undefined) {
    if (!item) return;
    if (item.disabled) {
      toast.info(`${item.label}: ${item.disabled.toLowerCase()}.`);
      return;
    }
    close();
    try {
      await item.run();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn’t work.");
    }
  }

  return (
    <>
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={results[safeActive] ? `palette-${results[safeActive]!.id}` : undefined}
          aria-label="Search commands"
          placeholder="Type a command or search…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setActive(Math.min(results.length - 1, safeActive + 1));
            else if (e.key === "ArrowUp") setActive(Math.max(0, safeActive - 1));
            else if (e.key === "Home") setActive(0);
            else if (e.key === "End") setActive(results.length - 1);
            else if (e.key === "Enter") void run(results[safeActive]);
            else return;
            e.preventDefault();
          }}
          className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground"
        />
        <div ref={listRef} id="palette-list" role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto p-1.5">
          {results.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No matching commands.</p>}
          {results.map((item, i) => {
            const showGroup = i === 0 || results[i - 1]!.group !== item.group;
            return (
              <div key={item.id}>
                {showGroup && <div className="px-3 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{item.group}</div>}
                <div
                  id={`palette-${item.id}`}
                  role="option"
                  aria-selected={i === safeActive}
                  aria-disabled={Boolean(item.disabled)}
                  onMouseMove={() => setActive(i)}
                  onClick={() => void run(item)}
                  className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm", i === safeActive && "bg-accent text-accent-foreground", item.disabled && "text-muted-foreground")}
                >
                  <span className="truncate">{item.label}</span>
                  {item.disabled ? <span className="shrink-0 text-xs">{item.disabled}</span> : item.hint && <kbd className="shrink-0 text-xs text-muted-foreground">{item.hint}</kbd>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t px-4 py-2 text-[11px] text-muted-foreground">
          <span>↑↓ to move · Enter to run · Esc to close</span>
          <span>{formatKeys("Mod+K", mac)}</span>
        </div>
    </>
  );
}
