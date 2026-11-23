/** Editor layout preferences (UI only, separate from designs). */
export type RailPanel = "templates" | "elements" | "text" | "uploads" | "photos" | "backgrounds" | "brand" | "projects" | "bulk";

export interface Workspace {
  leftWidth: number;
  rightWidth: number;
  rightOpen: boolean;
  /** Which left panel is open; "auto" until the user chooses (open on wide screens, closed on narrow ones). */
  panel: RailPanel | null | "auto";
  focus: boolean;
  pageStrip: boolean;
}

export const WORKSPACE_KEY = "tbcs.workspace";
export const PANEL_LIMITS = { min: 220, max: 520, default: 288 } as const;

export const DEFAULT_WORKSPACE: Workspace = {
  leftWidth: PANEL_LIMITS.default,
  rightWidth: PANEL_LIMITS.default,
  rightOpen: true,
  panel: "auto",
  focus: false,
  pageStrip: true,
};

const RAIL: readonly string[] = ["templates", "elements", "text", "uploads", "photos", "backgrounds", "brand", "projects", "bulk"];

export const clampWidth = (n: number): number => Math.min(PANEL_LIMITS.max, Math.max(PANEL_LIMITS.min, Math.round(n)));

/** Accept anything stored (old, edited, corrupt) and return valid layout preferences. */
export function sanitizeWorkspace(raw: unknown): Workspace {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const width = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? clampWidth(v) : PANEL_LIMITS.default);
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  return {
    leftWidth: width(o.leftWidth),
    rightWidth: width(o.rightWidth),
    rightOpen: bool(o.rightOpen, true),
    panel: o.panel === null ? null : typeof o.panel === "string" && RAIL.includes(o.panel) ? (o.panel as RailPanel) : "auto",
    // Focus mode is a momentary state: always start with the chrome visible.
    focus: false,
    pageStrip: bool(o.pageStrip, true),
  };
}
