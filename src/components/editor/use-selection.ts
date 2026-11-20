"use client";

import { useMemo } from "react";
import type { DesignElement } from "@/lib/document/schema";
import { selectActivePage } from "@/lib/editor/selectors";
import { useEditor } from "./editor-context";

/** Selected elements of the active page, in z-order. Derived with useMemo so selectors stay referentially stable. */
export function useSelectedElements(): DesignElement[] {
  const page = useEditor(selectActivePage);
  const ids = useEditor((s) => s.selectedIds);
  return useMemo(() => {
    const set = new Set(ids);
    return page.elements.filter((e) => set.has(e.id));
  }, [page.elements, ids]);
}
