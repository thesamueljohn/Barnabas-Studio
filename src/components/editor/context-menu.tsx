"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { buildContextMenu, type MenuEntry } from "@/lib/editor/menu";
import { formatKeys, isMacPlatform } from "@/lib/editor/shortcuts";
import { useEditorStore } from "./editor-context";

const MARGIN = 8;

/**
 * Right-click menu. Items come from `buildContextMenu` (only actions that apply) and run the same
 * registered commands as shortcuts and buttons. Keyboard: arrows, Home/End, Enter/Space, Escape.
 */
export function ContextMenu({ at, onClose }: { at: { x: number; y: number }; onClose: () => void }) {
  const store = useEditorStore();
  const ref = useRef<HTMLDivElement>(null);
  // Built once per opening so items don't shift under the pointer.
  const [entries] = useState<MenuEntry[]>(() => buildContextMenu(store.getState()));
  const [pos, setPos] = useState(at);
  const mac = isMacPlatform();

  // Keep the menu inside the viewport and move focus into it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(MARGIN, Math.min(at.x, window.innerWidth - r.width - MARGIN)),
      y: Math.max(MARGIN, Math.min(at.y, window.innerHeight - r.height - MARGIN)),
    });
    el.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [at]);

  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("mousedown", away, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      window.removeEventListener("mousedown", away, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);

  function onKeyDown(e: React.KeyboardEvent) {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => items[(n + items.length) % items.length]?.focus();
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Element actions"
      data-testid="context-menu"
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-50 min-w-52 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
    >
      {entries.map((entry, i) =>
        entry.type === "separator" ? (
          <div key={`s${i}`} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              entry.run(store);
            }}
            className="flex w-full items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-left outline-none hover:bg-accent focus:bg-accent"
          >
            <span>{entry.label}</span>
            {entry.combo && <kbd className="text-xs text-muted-foreground">{formatKeys(entry.combo, mac)}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
