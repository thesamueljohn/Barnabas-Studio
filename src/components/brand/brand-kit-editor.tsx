"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, Plus, TriangleAlert, Trash2, Upload } from "lucide-react";
import { AssetThumb, UploadButton } from "@/components/editor/asset-grid";
import { ColorField, NativeSelect, NumberField, Section } from "@/components/editor/properties/fields";
import { FontSelect } from "@/components/editor/properties/font-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAssets } from "@/lib/assets/store";
import { addColor, addLogo, addTextStyle, removeColor, removeLogo, removeTextStyle, renameKit, setFonts, updateColor, updateTextStyle } from "@/lib/brand/commands";
import { reloadBrandKit, useBrandKit } from "@/lib/brand/store";
import { resolveFontFamily } from "@/lib/fonts/registry";

const WEIGHTS = [300, 400, 500, 600, 700, 800].map((value) => ({ value, label: { 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold" }[value]! }));

function SaveIndicator() {
  const status = useBrandKit((s) => s.saveStatus);
  const error = useBrandKit((s) => s.error);
  return (
    <div role="status" aria-live="polite" data-testid="brand-save-status" data-status={status} className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {status === "saving" && (
        <>
          <Loader2 className="size-3.5 animate-spin" /> Saving…
        </>
      )}
      {status === "saved" && (
        <>
          <Check className="size-3.5 text-primary" /> Saved
        </>
      )}
      {status === "error" && (
        <span className="flex items-center gap-1.5 text-destructive" title={error ?? undefined}>
          <TriangleAlert className="size-3.5" /> Not saved
        </span>
      )}
    </div>
  );
}

function ColorsSection() {
  const colors = useBrandKit((s) => s.kit!.colors);
  const update = useBrandKit((s) => s.update);
  const [hex, setHex] = useState("#1f3a8a");
  const [name, setName] = useState("");
  const duplicate = colors.some((c) => c.hex.toLowerCase() === hex.toLowerCase());

  return (
    <Section title="Colours">
      <p className="text-xs text-muted-foreground">Your palette appears as swatches next to every colour field in the editor, and in the Brand panel.</p>
      {colors.length === 0 && <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No colours yet. Add the colours you use, picked or typed as hex values.</p>}
      <ul className="grid gap-2" data-testid="brand-colors">
        {colors.map((c) => (
          <li key={c.id} className="flex items-center gap-2" data-testid="brand-color">
            <input
              type="color"
              aria-label={`${c.name} colour`}
              value={c.hex}
              onChange={(e) => update(updateColor(c.id, { hex: e.target.value }))}
              className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
            />
            <Input aria-label={`Name of ${c.name}`} value={c.name} maxLength={60} onChange={(e) => update(updateColor(c.id, { name: e.target.value }))} className="h-9" />
            <code className="w-20 shrink-0 text-xs text-muted-foreground uppercase">{c.hex}</code>
            <Button variant="ghost" size="icon-sm" aria-label={`Remove ${c.name}`} onClick={() => update(removeColor(c.id))}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (duplicate) return;
          update(addColor(hex, name));
          setName("");
        }}
      >
        <div className="w-40">
          <ColorField label="New colour" value={hex} onChange={setHex} />
        </div>
        <Input aria-label="New colour name" placeholder="Name (optional)" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-8 w-44" />
        <Button type="submit" size="sm" disabled={duplicate || colors.length >= 24}>
          <Plus /> Add colour
        </Button>
        {duplicate && <span className="text-xs text-muted-foreground">Already in your palette.</span>}
      </form>
    </Section>
  );
}

function FontsSection() {
  const heading = useBrandKit((s) => s.kit!.headingFont);
  const body = useBrandKit((s) => s.kit!.bodyFont);
  const update = useBrandKit((s) => s.update);
  return (
    <Section title="Fonts">
      <p className="text-xs text-muted-foreground">Choose from the bundled fonts or ones you’ve uploaded from the editor’s Text panel. Use them in text styles below.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { label: "Heading font", value: heading, key: "headingFont" as const },
          { label: "Body font", value: body, key: "bodyFont" as const },
        ].map((f) => (
          <div key={f.key} className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">{f.label}</span>
            <FontSelect label={f.label} value={f.value} onChange={(family) => update(setFonts({ [f.key]: family }))} />
            <span className="truncate text-2xl" style={{ fontFamily: resolveFontFamily(f.value) }}>
              Aa Bb Cc 123
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}

function LogosSection() {
  const logos = useBrandKit((s) => s.kit!.logos);
  const update = useBrandKit((s) => s.update);
  const images = useAssets((s) => s.images);
  const addImages = useAssets((s) => s.addImages);
  const assetsStatus = useAssets((s) => s.status);
  const load = useAssets((s) => s.load);

  useEffect(() => {
    if (assetsStatus === "idle") void load();
  }, [assetsStatus, load]);

  const available = images.filter((i) => !logos.includes(i.id));

  return (
    <Section title="Logos">
      <p className="text-xs text-muted-foreground">Upload your own logo files (PNG, JPEG, WebP or SVG). Nothing is bundled or invented for you. In the editor, click a logo to place it.</p>
      <div className="flex flex-wrap items-center gap-2">
        <UploadButton
          onFiles={async (files) => {
            const added = await addImages(files);
            added.forEach((a) => update(addLogo(a.id)));
          }}
        >
          <Upload /> Upload a logo
        </UploadButton>
      </div>
      {logos.length === 0 ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No logos yet.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4" data-testid="brand-logos">
          {logos.map((id) => {
            const asset = images.find((i) => i.id === id);
            return (
              <li key={id} className="group relative">
                <div className="aspect-square overflow-hidden rounded-lg border bg-[repeating-conic-gradient(#f3f3f3_0_25%,#fff_0_50%)] bg-[length:12px_12px] p-2">
                  {asset ? <AssetThumb asset={asset} /> : <div className="flex size-full items-center justify-center text-center text-[11px] text-muted-foreground">File removed</div>}
                </div>
                <button
                  type="button"
                  aria-label={`Remove logo ${asset?.name ?? ""}`.trim()}
                  onClick={() => update(removeLogo(id))}
                  className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-md bg-card/90 text-muted-foreground shadow-sm hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {available.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Choose from your uploads ({available.length})</summary>
          <ul className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {available.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  aria-label={`Use ${a.name} as a logo`}
                  onClick={() => update(addLogo(a.id))}
                  className="aspect-square w-full overflow-hidden rounded-lg border p-1 transition outline-none hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <AssetThumb asset={a} />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function TextStylesSection() {
  const styles = useBrandKit((s) => s.kit!.textStyles);
  const headingFont = useBrandKit((s) => s.kit!.headingFont);
  const update = useBrandKit((s) => s.update);

  return (
    <Section title="Text styles">
      <p className="text-xs text-muted-foreground">Sizes are for a 1080 px design and scale to other canvases. In the editor, add a style as new text or apply it to selected text.</p>
      <ul className="grid gap-4" data-testid="brand-text-styles">
        {styles.map((s) => (
          <li key={s.id} className="grid gap-3 rounded-xl border p-3" data-testid="brand-text-style">
            <div className="flex items-center gap-2">
              <Input aria-label={`Style name ${s.name}`} value={s.name} maxLength={60} onChange={(e) => update(updateTextStyle(s.id, { name: e.target.value || s.name }))} className="h-8 font-medium" />
              <Button variant="ghost" size="icon-sm" aria-label={`Delete style ${s.name}`} onClick={() => update(removeTextStyle(s.id))}>
                <Trash2 />
              </Button>
            </div>
            <div
              className="truncate rounded-lg bg-pasteboard px-3 py-2"
              style={{
                fontFamily: resolveFontFamily(s.fontFamily),
                fontWeight: s.fontWeight,
                fontStyle: s.italic ? "italic" : "normal",
                color: s.color,
                fontSize: Math.min(40, Math.max(14, s.fontSize / 2.4)),
                letterSpacing: `${s.letterSpacing / 20}px`,
              }}
            >
              The quick brown fox
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FontSelect label={`Font for ${s.name}`} value={s.fontFamily} onChange={(fontFamily) => update(updateTextStyle(s.id, { fontFamily }))} />
              <NativeSelect label={`Weight for ${s.name}`} value={String(s.fontWeight)} onChange={(v) => update(updateTextStyle(s.id, { fontWeight: Number(v) }))}>
                {WEIGHTS.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.label}
                  </option>
                ))}
              </NativeSelect>
              <NumberField label={`Size of ${s.name}`} value={s.fontSize} min={8} max={400} suffix="px" onCommit={(fontSize) => update(updateTextStyle(s.id, { fontSize }))} />
              <NumberField label={`Line height of ${s.name}`} value={s.lineHeight} min={0.8} max={3} step={0.05} onCommit={(lineHeight) => update(updateTextStyle(s.id, { lineHeight }))} />
              <NumberField label={`Letter spacing of ${s.name}`} value={s.letterSpacing} min={-10} max={50} step={0.5} suffix="px" onCommit={(letterSpacing) => update(updateTextStyle(s.id, { letterSpacing }))} />
              <ColorField label={`Colour of ${s.name}`} value={s.color} onChange={(color) => update(updateTextStyle(s.id, { color }))} />
            </div>
            <label className="flex items-center justify-between text-sm">
              Italic
              <Switch aria-label={`Italic for ${s.name}`} checked={s.italic} onCheckedChange={(italic) => update(updateTextStyle(s.id, { italic }))} />
            </label>
          </li>
        ))}
      </ul>
      <div>
        <Button variant="outline" size="sm" disabled={styles.length >= 12} onClick={() => update(addTextStyle("New style", { fontFamily: headingFont }))}>
          <Plus /> Add text style
        </Button>
      </div>
    </Section>
  );
}

export function BrandKitEditor() {
  const status = useBrandKit((s) => s.status);
  const error = useBrandKit((s) => s.error);
  const name = useBrandKit((s) => s.kit?.name);
  const update = useBrandKit((s) => s.update);
  const load = useBrandKit((s) => s.load);

  useEffect(() => {
    void load();
    // Flush a pending save if the tab is hidden or closed before the debounce fires.
    const flush = () => void useBrandKit.getState().flush();
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [load]);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 pb-20">
      <header className="py-8">
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 mb-2" })}>
          <ArrowLeft /> Dashboard
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight">Brand Kit</h1>
            <p className="text-sm text-muted-foreground">Colours, fonts, logos and text styles, kept in this browser and available in every design.</p>
          </div>
          <SaveIndicator />
        </div>
      </header>

      {status === "error" && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-4 text-destructive" />
          <div className="flex-1">
            <div className="font-medium">Couldn’t open the Brand Kit</div>
            <div className="text-muted-foreground">{error}</div>
          </div>
          <Button size="sm" variant="outline" onClick={() => void reloadBrandKit()}>
            Retry
          </Button>
        </div>
      )}
      {(status === "idle" || status === "loading") && (
        <div className="grid gap-4" role="status" aria-busy="true" aria-label="Loading Brand Kit">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {status === "ready" && (
        <div className="rounded-xl border bg-card p-5">
          <Section title="Name">
            <Input aria-label="Brand Kit name" value={name ?? ""} maxLength={80} onChange={(e) => update(renameKit(e.target.value))} />
          </Section>
          <ColorsSection />
          <FontsSection />
          <LogosSection />
          <TextStylesSection />
        </div>
      )}
    </div>
  );
}
