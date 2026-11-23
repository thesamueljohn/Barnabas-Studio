"use client";

import { useRef } from "react";
import { Check, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { accentHex, useAppearance } from "@/components/appearance/appearance-store";
import { contrast } from "@/lib/appearance/color";
import { ACCENTS, type Density, type MotionPreference, type ThemePreference } from "@/lib/appearance/model";
import { cn } from "@/lib/utils";

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-b py-6 first:pt-0 last:border-b-0">
      <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; description?: string; preview?: React.ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-3 sm:grid-cols-3">
      {options.map((o) => {
        const checked = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => onChange(o.value)}
            className={cn(
              "group flex flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/40",
              checked && "border-primary ring-1 ring-primary",
            )}
          >
            {o.preview}
            <span className="flex items-center justify-between text-sm font-medium">
              {o.label}
              {checked && <Check className="size-4 text-primary" aria-hidden />}
            </span>
            {o.description && <span className="text-xs text-muted-foreground">{o.description}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A miniature of the app drawn with the *target* theme's own tokens, so each choice previews itself. */
function ThemePreview({ theme }: { theme: "light" | "dark" | "system" }) {
  const dual = theme === "system";
  const half = (t: "light" | "dark", clip?: string) => (
    <div data-theme={t} className="absolute inset-0 bg-background" style={clip ? { clipPath: clip } : undefined} aria-hidden>
      <div className="absolute inset-x-0 top-0 h-3 border-b bg-card" />
      <div className="absolute top-3 bottom-0 left-0 w-5 border-r bg-card" />
      <div className="absolute top-5 right-2 bottom-2 left-8 rounded-sm bg-pasteboard" />
      <div className="absolute top-8 left-12 h-6 w-8 rounded-[2px] bg-white shadow-sm" />
      <div className="absolute top-1 right-2 h-1 w-6 rounded-full bg-primary" />
    </div>
  );
  return (
    <div className="relative h-20 overflow-hidden rounded-lg border" aria-hidden>
      {dual ? (
        <>
          {half("light")}
          {half("dark", "polygon(50% 0, 100% 0, 100% 100%, 50% 100%)")}
        </>
      ) : (
        half(theme)
      )}
    </div>
  );
}

export function AppearanceSettings() {
  const customInput = useRef<HTMLInputElement>(null);
  const loaded = useAppearance((s) => s.loaded);
  const theme = useAppearance((s) => s.theme);
  const accent = useAppearance((s) => s.accent);
  const density = useAppearance((s) => s.density);
  const motion = useAppearance((s) => s.motion);
  const resolved = useAppearance((s) => s.resolved);
  const update = useAppearance((s) => s.update);
  const setCustomAccent = useAppearance((s) => s.setCustomAccent);
  const reset = useAppearance((s) => s.reset);

  if (!loaded) return <Skeleton className="h-96 w-full" aria-busy="true" />;

  const hex = accentHex({ accent }, resolved);
  // Contrast of button text on the accent, in the current theme (white text on light accents, near-black on dark ones).
  const textOn = resolved === "dark" ? "#14110d" : "#fbfaf8";
  const ratio = contrast(hex, textOn);

  return (
    <div>
      <header className="mb-6">
        <h2 className="font-heading text-2xl font-semibold tracking-tight">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          These settings change how Barnabas Studio looks. <strong className="font-medium text-foreground">They never change your designs</strong>: page colours, text, images, templates and Brand Kits stay exactly as you made them.
        </p>
      </header>

      <Section title="Theme" hint="System follows your device and switches automatically.">
        <Choice<ThemePreference>
          label="Theme"
          value={theme}
          onChange={(v) => update({ theme: v })}
          options={[
            { value: "light", label: "Light", preview: <ThemePreview theme="light" /> },
            { value: "dark", label: "Dark", preview: <ThemePreview theme="dark" /> },
            { value: "system", label: "System", preview: <ThemePreview theme="system" /> },
          ]}
        />
      </Section>

      <Section title="Accent colour" hint="Used for buttons, selection, focus rings and highlights in the interface.">
        <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-3">
          {ACCENTS.map((a) => {
            const swatch = accentHex({ accent: a }, resolved);
            const checked = accent.id === a.id;
            return (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={a.label}
                title={a.label}
                onClick={() => update({ accent: { id: a.id, h: a.h, c: a.c } })}
                className={cn("flex size-9 items-center justify-center rounded-full border-2 border-transparent outline-none transition-transform hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50", checked && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
                style={{ backgroundColor: swatch }}
              >
                {checked && <Check className="size-4" style={{ color: textOn }} aria-hidden />}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={accent.id === "custom"}
            onClick={() => {
              // Choosing "Custom" selects the current custom colour (or a starting one) and opens the colour picker.
              if (accent.id !== "custom") setCustomAccent(accent.hex ?? hex);
              customInput.current?.click();
            }}
            className={cn("flex h-9 items-center gap-2 rounded-full border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40", accent.id === "custom" && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
          >
            <span className="size-4 rounded-full border" style={{ backgroundColor: accent.id === "custom" ? hex : "transparent" }} aria-hidden />
            Custom
          </button>
          <input ref={customInput} type="color" aria-label="Custom accent colour" tabIndex={-1} className="sr-only" value={accent.hex ?? "#2f6f5e"} onChange={(e) => setCustomAccent(e.target.value)} />
        </div>
        {accent.id === "custom" && (
          <div className="mt-3 flex max-w-xs items-center gap-2">
            <Input
              aria-label="Custom accent hex"
              defaultValue={accent.hex}
              key={accent.hex}
              maxLength={7}
              className="h-8 font-mono uppercase"
              onBlur={(e) => {
                if (!setCustomAccent(e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`)) toast.error("Use a 6-digit hex colour, like #2f6f5e.");
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground" data-testid="accent-contrast">
          Text on accent buttons has a contrast ratio of {ratio.toFixed(1)}:1 ({ratio >= 4.5 ? "meets" : "below"} the 4.5:1 reading standard). Custom colours keep their hue; brightness is adjusted per theme so text stays readable.
        </p>
      </Section>

      <Section title="Interface density" hint="Compact fits more on screen by scaling the whole interface down slightly. Your canvas is not affected.">
        <Choice<Density>
          label="Interface density"
          value={density}
          onChange={(v) => update({ density: v })}
          options={[
            { value: "comfortable", label: "Comfortable", description: "Roomier spacing and larger controls." },
            { value: "compact", label: "Compact", description: "About 10% smaller, for more on screen." },
          ]}
        />
      </Section>

      <Section title="Motion" hint="Reduce motion removes slides, fades and spinners' movement. Changes still happen, just without animation.">
        <Choice<MotionPreference>
          label="Motion"
          value={motion}
          onChange={(v) => update({ motion: v })}
          options={[
            { value: "system", label: "Match my device", description: "Follows your operating system setting." },
            { value: "reduce", label: "Reduce motion", description: "Always minimise animation." },
            { value: "full", label: "Full motion", description: "Animate, even if the device asks to reduce." },
          ]}
        />
      </Section>

      <Section title="Preview">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          <Button>Primary action</Button>
          <Button variant="outline">Secondary</Button>
          <Button variant="ghost">Quiet</Button>
          <Input aria-label="Sample field" placeholder="A text field" className="w-44" readOnly />
          <span className="rounded-md bg-accent px-2 py-1 text-xs text-accent-foreground">Selected</span>
        </div>
      </Section>

      <div className="pt-2">
        <Button
          variant="outline"
          onClick={() => {
            reset();
            toast.success("Appearance reset to defaults.");
          }}
        >
          <RotateCcw /> Reset to defaults
        </Button>
      </div>
    </div>
  );
}

