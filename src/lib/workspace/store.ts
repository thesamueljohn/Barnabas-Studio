"use client";

import { create } from "zustand";
import { clampWidth, DEFAULT_WORKSPACE, sanitizeWorkspace, WORKSPACE_KEY, type RailPanel, type Workspace } from "./model";

interface WorkspaceState extends Workspace {
  loaded: boolean;
  load: () => void;
  setLeftWidth: (n: number) => void;
  setRightWidth: (n: number) => void;
  setPanel: (p: RailPanel | null) => void;
  /** Open this rail panel, or close it if it is already the open one. */
  togglePanel: (p: RailPanel) => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  togglePageStrip: () => void;
  toggleFocus: () => void;
  resetLayout: () => void;
}

const persistable = (s: Workspace) => ({ leftWidth: s.leftWidth, rightWidth: s.rightWidth, rightOpen: s.rightOpen, panel: s.panel, pageStrip: s.pageStrip });

/** The panel the editor should show right now ("auto" means: open on wide screens only). */
export const effectivePanel = (panel: Workspace["panel"], viewportWidth: number): RailPanel | null => (panel === "auto" ? (viewportWidth < 1100 ? null : "elements") : panel);

export const useWorkspace = create<WorkspaceState>((set, get) => {
  const save = () => {
    try {
      localStorage.setItem(WORKSPACE_KEY, JSON.stringify(persistable(get())));
    } catch {
      /* storage blocked: the layout still applies for this session */
    }
  };
  const change = (patch: Partial<Workspace>) => {
    set(patch);
    save();
  };
  return {
    ...DEFAULT_WORKSPACE,
    loaded: false,
    load: () => {
      let stored: unknown = null;
      try {
        stored = JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "null");
      } catch {
        /* corrupt: defaults */
      }
      set({ ...sanitizeWorkspace(stored), loaded: true });
    },
    setLeftWidth: (n) => change({ leftWidth: clampWidth(n) }),
    setRightWidth: (n) => change({ rightWidth: clampWidth(n) }),
    setPanel: (panel) => change({ panel }),
    togglePanel: (p) => {
      const current = effectivePanel(get().panel, typeof window === "undefined" ? 1280 : window.innerWidth);
      change({ panel: current === p ? null : p });
    },
    toggleSidebar: () => {
      const current = effectivePanel(get().panel, typeof window === "undefined" ? 1280 : window.innerWidth);
      change({ panel: current ? null : "elements" });
    },
    toggleInspector: () => change({ rightOpen: !get().rightOpen }),
    togglePageStrip: () => change({ pageStrip: !get().pageStrip }),
    toggleFocus: () => set({ focus: !get().focus }),
    resetLayout: () => {
      set({ ...DEFAULT_WORKSPACE, loaded: true });
      save();
    },
  };
});
