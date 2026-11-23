"use client";

import { useSyncExternalStore } from "react";
import { Keyboard } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { COMMANDS, displayCombos, formatKeys, isMacPlatform, type CommandGroup } from "@/lib/editor/shortcuts";
import { useEditor, useEditorStore } from "./editor-context";

const GROUPS: CommandGroup[] = ["File", "Edit", "Selection", "Arrange", "Move", "View", "Help"];

/** Pointer shortcuts aren't commands, so they're listed here (kept next to the behaviour they describe). */
const POINTER: { combo: string; label: string }[] = [
  { combo: "Shift+Click", label: "Add or remove from the selection (groups move as one)" },
  { combo: "Mod+Click", label: "Pick the object underneath; click again to go deeper" },
  { combo: "Alt+Drag", label: "Duplicate while dragging" },
  { combo: "Shift+Drag", label: "Move along one axis only" },
  { combo: "Space+Drag", label: "Pan the canvas" },
  { combo: "Double-click", label: "Edit text, or step into a group" },
  { combo: "Mod+Wheel", label: "Zoom" },
];

const subscribe = () => () => {};

export function ShortcutsDialog() {
  const store = useEditorStore();
  const open = useEditor((s) => s.shortcutsOpen);
  // Platform is only known in the browser; this avoids a hydration mismatch.
  const mac = useSyncExternalStore(subscribe, isMacPlatform, () => false);
  const fmt = (c: string) => formatKeys(c, mac);

  return (
    <Dialog open={open} onOpenChange={(o) => store.getState().setShortcutsOpen(o)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="size-5" aria-hidden /> Keyboard shortcuts
          </DialogTitle>
          <DialogDescription>
            Shortcuts don’t act while you’re typing in a field. Every action is also available from the panels and buttons. Showing {mac ? "Mac" : "Windows/Linux"} keys.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 sm:grid-cols-2">
          {GROUPS.map((g) => {
            const items = COMMANDS.filter((c) => c.group === g && c.chords.length > 0 && !(g === "Move" && c.id.endsWith("Big")));
            if (items.length === 0) return null;
            return (
              <section key={g} aria-label={g}>
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g === "Move" ? "Nudge" : g}</h3>
                <dl className="grid gap-1.5 text-sm">
                  {g === "Move" ? (
                    <div className="flex items-center justify-between gap-3">
                      <dt>Nudge selection (Shift = 10 px)</dt>
                      <dd><kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs">← ↑ → ↓</kbd></dd>
                    </div>
                  ) : (
                    items.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3">
                        <dt>{c.label}</dt>
                        <dd className="flex gap-1">
                          {displayCombos(c).map((combo) => (
                            <kbd key={combo} className="rounded border bg-muted px-1.5 py-0.5 text-xs whitespace-nowrap">{fmt(combo)}</kbd>
                          ))}
                        </dd>
                      </div>
                    ))
                  )}
                </dl>
              </section>
            );
          })}
          <section aria-label="Mouse" className="sm:col-span-2">
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Mouse</h3>
            <dl className="grid gap-1.5 text-sm sm:grid-cols-2 sm:gap-x-8">
              {POINTER.map((p) => (
                <div key={p.combo} className="flex items-center justify-between gap-3">
                  <dt>{p.label}</dt>
                  <dd><kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs whitespace-nowrap">{fmt(p.combo.replace("Click", "Click"))}</kbd></dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
