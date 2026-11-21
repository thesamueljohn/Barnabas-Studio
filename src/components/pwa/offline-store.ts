"use client";

import { create } from "zustand";

export type WorkerState = "unsupported" | "development" | "installing" | "ready" | "error";

interface OfflineState {
  online: boolean;
  worker: WorkerState;
  setOnline: (online: boolean) => void;
  setWorker: (worker: WorkerState) => void;
}

export const useOffline = create<OfflineState>((set) => ({
  online: true,
  worker: "installing",
  setOnline: (online) => set({ online }),
  setWorker: (worker) => set({ worker }),
}));
