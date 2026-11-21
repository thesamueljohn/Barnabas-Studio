"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useBrandKit } from "@/lib/brand/store";
import { cn } from "@/lib/utils";

export function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-3 border-b py-4 first:pt-0 last:border-b-0", className)}>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
  suffix,
  mixed,
}: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  mixed?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));

  function commit() {
    if (draft === null) return;
    const n = parseFloat(draft);
    setDraft(null);
    if (Number.isFinite(n)) onCommit(round(clamp(n)));
  }

  return (
    <label className="grid gap-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="relative">
        <Input
          aria-label={label}
          inputMode="decimal"
          value={draft ?? (mixed ? "" : String(round(value)))}
          placeholder={mixed ? "Mixed" : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            else if (e.key === "Escape") setDraft(null);
            else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const delta = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
              setDraft(null);
              onCommit(round(clamp((Number.isFinite(value) ? value : 0) + delta)));
            }
          }}
          className={cn("h-8 tabular-nums", suffix && "pr-7")}
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px]">{suffix}</span>}
      </span>
    </label>
  );
}

export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format = (n) => String(round(n)),
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (n: number) => string;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <Label>{label}</Label>
        <span className="tabular-nums">{format(value)}</span>
      </div>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0]! : v)}
      />
    </div>
  );
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const NO_COLORS: readonly { id: string; name: string; hex: string }[] = [];

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const brandColors = useBrandKit((s) => s.kit?.colors) ?? NO_COLORS;
  const text = draft ?? value;

  function commit() {
    const normalized = text.startsWith("#") ? text : `#${text}`;
    if (HEX.test(normalized)) onChange(normalized.toLowerCase());
    setDraft(null);
  }

  // Native colour inputs only accept #rrggbb; guard against 3/8-digit values from older documents.
  const swatch = HEX.test(value) ? value : "#000000";

  return (
    <div className="grid gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={swatch}
          onChange={(e) => onChange(e.target.value)}
          className="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
        <Input
          aria-label={`${label} hex`}
          value={text}
          maxLength={7}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="h-8 font-mono uppercase"
        />
      </div>
      {brandColors.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label}: brand colours`}>
          {brandColors.map((c) => (
            <button
              key={c.id}
              type="button"
              title={`${c.name} ${c.hex}`}
              aria-label={`Use brand colour ${c.name} for ${label}`}
              onClick={() => onChange(c.hex)}
              style={{ backgroundColor: c.hex }}
              className={cn(
                "size-5 rounded-full border border-black/15 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                value.toLowerCase() === c.hex.toLowerCase() && "ring-2 ring-primary ring-offset-1",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.title ?? String(o.label)}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex h-7 flex-1 items-center justify-center rounded-md px-2 text-xs transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === o.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function NativeSelect({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn("h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50", className)}
    >
      {children}
    </select>
  );
}
