import { create } from "zustand";

/** The browser's install prompt event (not in lib.dom). It can be used once, from a click. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "unknown" | "available" | "installed" | "unavailable";

interface InstallStore {
  state: InstallState;
  event: BeforeInstallPromptEvent | null;
  setAvailable: (e: BeforeInstallPromptEvent) => void;
  setInstalled: () => void;
  setUnavailable: () => void;
  /** Show the browser's own install dialog. Resolves to whether the user accepted. */
  install: () => Promise<boolean>;
}

export const useInstall = create<InstallStore>((set, get) => ({
  state: "unknown",
  event: null,
  setAvailable: (event) => set({ event, state: "available" }),
  setInstalled: () => set({ state: "installed", event: null }),
  setUnavailable: () => set((s) => (s.state === "unknown" ? { state: "unavailable" } : s)),
  install: async () => {
    const event = get().event;
    if (!event) return false;
    set({ event: null }); // a prompt event is single-use
    await event.prompt();
    const { outcome } = await event.userChoice;
    set(outcome === "accepted" ? { state: "installed" } : { state: "unavailable" });
    return outcome === "accepted";
  },
}));

/** True when the page is running as an installed app window rather than a browser tab. */
export function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
