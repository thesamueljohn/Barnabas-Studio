"use client";

import { useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { buttonVariants, Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAssets } from "@/lib/assets/store";
import { reloadBrandKit, useBrandKit } from "@/lib/brand/store";
import { applyBrandColor, applyBrandTextStyle } from "@/lib/editor/brand";
import { insertDescriptor } from "@/lib/editor/insert";
import { resolveFontFamily } from "@/lib/fonts/registry";
import { AssetThumb } from "../asset-grid";
import { useEditor, useEditorStore } from "../editor-context";

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>;
}

export function BrandPanel() {
  const store = useEditorStore();
  const status = useBrandKit((s) => s.status);
  const error = useBrandKit((s) => s.error);
  const kit = useBrandKit((s) => s.kit);
  const load = useBrandKit((s) => s.load);
  const images = useAssets((s) => s.images);
  const hasSelection = useEditor((s) => s.selectedIds.length > 0);

  useEffect(() => {
    void load();
  }, [load]);

  if (status === "error") {
    return (
      <div role="alert" className="grid gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
        <div>{error}</div>
        <Button size="sm" variant="outline" onClick={() => void reloadBrandKit()}>
          Retry
        </Button>
      </div>
    );
  }
  if (!kit) return <Skeleton className="h-32 w-full" />;

  const empty = kit.colors.length === 0 && kit.logos.length === 0;

  return (
    <div className="grid gap-5">
      {empty && (
        <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          Your Brand Kit is empty. Add your colours and upload your logo, and they’ll appear here.
        </p>
      )}

      <section className="grid gap-2" aria-label="Brand colours">
        <Heading>Colours</Heading>
        {kit.colors.length === 0 ? (
          <p className="text-xs text-muted-foreground">No colours yet.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {kit.colors.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={`${c.name} ${c.hex}`}
                  aria-label={`Apply ${c.name}`}
                  onClick={() => {
                    const result = applyBrandColor(store, c.hex);
                    if (result === "background") toast.success(`Page background set to ${c.name}.`);
                  }}
                  style={{ backgroundColor: c.hex }}
                  className="size-8 rounded-full border border-black/15 outline-none hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {hasSelection ? "Applies to the selected elements (text colour, fill or line colour)." : "Nothing selected, so this sets the page background."}
            </p>
          </>
        )}
      </section>

      <section className="grid gap-2" aria-label="Brand text styles">
        <Heading>Text styles</Heading>
        {kit.textStyles.map((s) => (
          <div key={s.id} className="rounded-lg border p-2.5" data-testid="brand-style-row">
            <div
              className="truncate"
              style={{
                fontFamily: resolveFontFamily(s.fontFamily),
                fontWeight: s.fontWeight,
                fontStyle: s.italic ? "italic" : "normal",
                color: s.color,
                fontSize: Math.min(28, Math.max(13, s.fontSize / 3)),
              }}
            >
              {s.name}
            </div>
            <div className="mt-2 flex gap-1.5">
              <Button size="xs" variant="outline" aria-label={`Add ${s.name} text`} onClick={() => insertDescriptor(store, { type: "textStyle", style: s })}>
                Add
              </Button>
              <Button
                size="xs"
                variant="outline"
                aria-label={`Apply ${s.name} to selected text`}
                onClick={() => {
                  const n = applyBrandTextStyle(store, s);
                  if (n === 0) toast.info("Select some text first.");
                }}
              >
                Apply to selection
              </Button>
            </div>
          </div>
        ))}
      </section>

      <section className="grid gap-2" aria-label="Brand logos">
        <Heading>Logos</Heading>
        {kit.logos.length === 0 ? (
          <p className="text-xs text-muted-foreground">No logos yet. Upload yours in the Brand Kit.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {kit.logos.map((id) => {
              const asset = images.find((i) => i.id === id);
              if (!asset) return null;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={`Add logo ${asset.name}`}
                    onClick={() => insertDescriptor(store, { type: "asset", assetId: asset.id, name: asset.name, width: asset.width ?? 512, height: asset.height ?? 512 })}
                    className="aspect-square w-full overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#f3f3f3_0_25%,#fff_0_50%)] bg-[length:12px_12px] p-1.5 transition outline-none hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <AssetThumb asset={asset} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Link href="/brand" className={buttonVariants({ variant: "outline", size: "sm" })}>
        Edit Brand Kit
      </Link>
    </div>
  );
}
