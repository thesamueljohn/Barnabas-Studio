"use client";

import { Check, Maximize, PanelLeft, PanelRight, PanelTop, RotateCcw, ScanEye } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { COMMANDS, displayCombos, formatKeys, isMacPlatform } from "@/lib/editor/shortcuts";
import { effectivePanel, useWorkspace } from "@/lib/workspace/store";
import { useEditorStore } from "./editor-context";

const find = (id: string) => COMMANDS.find((c) => c.id === id)!;

/** Workspace layout controls. Each item runs the same command as its shortcut and the command palette. */
export function ViewMenu() {
  const store = useEditorStore();
  const panel = useWorkspace((s) => s.panel);
  const rightOpen = useWorkspace((s) => s.rightOpen);
  const pageStrip = useWorkspace((s) => s.pageStrip);
  const sidebarOpen = effectivePanel(panel, typeof window === "undefined" ? 1280 : window.innerWidth) !== null;
  const mac = isMacPlatform();

  const items = [
    { id: "toggleSidebar", label: "Side panel", icon: PanelLeft, checked: sidebarOpen },
    { id: "toggleInspector", label: "Properties", icon: PanelRight, checked: rightOpen },
    { id: "togglePages", label: "Page strip", icon: PanelTop, checked: pageStrip },
  ] as const;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="View and layout" className={buttonVariants({ variant: "ghost", size: "icon-sm" })} data-testid="view-menu">
        <ScanEye />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {items.map(({ id, label, icon: Icon, checked }) => {
          const c = find(id);
          const combo = c.chords.length ? formatKeys(displayCombos(c)[0]!, mac) : null;
          return (
            <DropdownMenuItem key={id} onClick={() => c.run(store)} aria-checked={checked} role="menuitemcheckbox">
              <Icon /> <span className="flex-1">{label}</span>
              {checked && <Check className="size-3.5" aria-hidden />}
              {combo && <kbd className="text-xs text-muted-foreground">{combo}</kbd>}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => find("focusMode").run(store)}>
          <ScanEye /> <span className="flex-1">Focus mode</span>
          <kbd className="text-xs text-muted-foreground">{formatKeys("Mod+.", mac)}</kbd>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => find("fullscreen").run(store)}>
          <Maximize /> Full screen
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => find("resetLayout").run(store)}>
          <RotateCcw /> Reset layout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
