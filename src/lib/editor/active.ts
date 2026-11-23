"use client";

import { create } from "zustand";
import type { EditorStore } from "./store";

/** The editor currently open, if any, for app-wide UI (the command palette) that lives outside the editor's React tree. */
export const useActiveEditor = create<{ store: EditorStore | null; set: (store: EditorStore | null) => void }>((set) => ({
  store: null,
  set: (store) => set({ store }),
}));
