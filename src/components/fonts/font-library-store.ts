import { create } from "zustand";

/** Open/close state of the global font library dialog (mounted once in the root layout). */
export const useFontLibrary = create<{ open: boolean; show: () => void; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  setOpen: (open) => set({ open }),
}));
