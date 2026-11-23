import { create } from "zustand";
import type { Project } from "@/lib/document/schema";
import { getFileLinkRepository } from "@/lib/persistence";

export interface LinkInfo {
  fileName: string;
  savedAt: number;
  /** The project object that was last written to the file (identity = unchanged; commands never mutate). */
  savedProject: Project | null;
}

/** Which open design is linked to a `.tbcs` file on disk, for the "saved to file" status. */
export const useFileLinks = create<{ links: Record<string, LinkInfo | undefined>; load: (projectId: string) => Promise<void>; markSaved: (projectId: string, fileName: string, project: Project) => void }>((set, get) => ({
  links: {},
  load: async (projectId) => {
    try {
      const link = await getFileLinkRepository().get(projectId);
      set({ links: { ...get().links, [projectId]: link ? { fileName: link.fileName, savedAt: link.savedAt, savedProject: get().links[projectId]?.savedProject ?? null } : undefined } });
    } catch {
      /* the status is informational; ignore storage problems here */
    }
  },
  markSaved: (projectId, fileName, project) => set({ links: { ...get().links, [projectId]: { fileName, savedAt: Date.now(), savedProject: project } } }),
}));
