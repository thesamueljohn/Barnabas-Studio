"use client";

import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssets } from "@/lib/assets/store";
import { setPageBackground } from "@/lib/editor/commands/project";
import { selectActivePage } from "@/lib/editor/selectors";
import { AssetGrid, UploadButton } from "../asset-grid";
import { useEditor, useEditorStore } from "../editor-context";
import { useImageActions } from "./uploads-panel";

const SWATCHES = ["#ffffff", "#f5f1e8", "#e8efe9", "#dbe8f5", "#fbe9e4", "#171717", "#23272f", "#0f2a4a", "#14532d", "#7c2d12", "#2f6f5e", "#1d4ed8"];

export function BackgroundsPanel() {
  const store = useEditorStore();
  const page = useEditor(selectActivePage);
  const { setBackground, importThen } = useImageActions();
  const remove = useAssets((s) => s.remove);
  const current = page.background.kind === "color" ? page.background.color.toLowerCase() : null;

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Colour</h3>
        <div className="grid grid-cols-6 gap-2">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Background ${c}`}
              aria-pressed={current === c}
              onClick={() => store.getState().dispatch(setPageBackground(page.id, { kind: "color", color: c }))}
              style={{ backgroundColor: c }}
              className="aspect-square rounded-md ring-1 ring-black/10 transition outline-none hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-primary"
            />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Use the Page panel on the right for any custom colour.</p>
      </div>

      <div className="grid gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Image</h3>
        <UploadButton onFiles={(files) => void importThen(files.slice(0, 1), setBackground)} className="w-full">
          <Upload /> Upload a background
        </UploadButton>
        {page.background.kind === "image" && (
          <Button variant="outline" onClick={() => store.getState().dispatch(setPageBackground(page.id, { kind: "color", color: "#ffffff" }))}>
            <X /> Remove background image
          </Button>
        )}
        <AssetGrid onPick={setBackground} onDelete={(a) => void remove(a)} emptyHint="Upload an image to use as this page’s background. It fills the page edge to edge." />
      </div>
    </div>
  );
}
