"use client";

import { FileUp } from "lucide-react";
import { useEffect, useState } from "react";
import { openTbcsBlob } from "@/lib/tbcs/actions";
import { TBCS_EXTENSION } from "@/lib/tbcs/format";

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

/** Drop a `.tbcs` file anywhere on the page to open it. Other files are ignored. */
export function DropToOpen() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setOver(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const prevent = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const file = Array.from(e.dataTransfer?.files ?? []).find((f) => f.name.toLowerCase().endsWith(TBCS_EXTENSION));
      if (file) void openTbcsBlob(file, null, file.name);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", drop);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm" aria-hidden>
      <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-primary bg-card px-8 py-6 text-lg font-medium shadow-lg">
        <FileUp className="size-6" /> Drop a {TBCS_EXTENSION} file to open it
      </div>
    </div>
  );
}
