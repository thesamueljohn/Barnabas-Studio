"use client";

import { Boxes, FolderOpen, Image as ImageIcon, LayoutTemplate, Palette, Shapes, Type, Upload, Wallpaper } from "lucide-react";
import { cn } from "@/lib/utils";

export const RAIL_ITEMS = [
  { id: "templates", label: "Templates", icon: LayoutTemplate },
  { id: "elements", label: "Elements", icon: Shapes },
  { id: "text", label: "Text", icon: Type },
  { id: "uploads", label: "Uploads", icon: Upload },
  { id: "photos", label: "Photos", icon: ImageIcon },
  { id: "backgrounds", label: "Backgrounds", icon: Wallpaper },
  { id: "brand", label: "Brand Kits", icon: Palette },
  { id: "projects", label: "Projects", icon: FolderOpen },
  { id: "bulk", label: "Bulk Create", icon: Boxes },
] as const;

export type RailId = (typeof RAIL_ITEMS)[number]["id"];

export function LeftRail({ active, onSelect }: { active: RailId | null; onSelect: (id: RailId) => void }) {
  return (
    <nav aria-label="Tools" className="flex w-[72px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r bg-card py-2">
      {RAIL_ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={active === id}
          onClick={() => onSelect(id)}
          className={cn(
            "mx-1.5 flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] leading-none text-muted-foreground transition outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            active === id && "bg-accent text-accent-foreground",
          )}
        >
          <Icon className="size-5" aria-hidden />
          <span className="text-center">{label}</span>
        </button>
      ))}
    </nav>
  );
}
