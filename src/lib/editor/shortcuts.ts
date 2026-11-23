import {
  alignSelection, copySelection, copyStyle, cutSelection, distributeSelection, pasteStyle, toggleLockSelection, deleteSelection, duplicateSelection, escapeSelection, groupSelection,
  nudgeSelection, pasteClipboard, reorderSelection, selectAll, ungroupSelection,
} from "./actions";
// Loaded on demand: it pulls in the font catalog (next/font) and file code that the command table itself doesn't need.
const files = () => import("@/lib/tbcs/actions");
import { useWorkspace } from "@/lib/workspace/store";
import { zoomOf } from "./selectors";
import { nextZoom, type EditorStore } from "./store";

/**
 * The editor's command registry. Shortcuts, toolbar buttons, the help dialog and (later) the context menu
 * all go through these entries, so a keyboard shortcut is never the only way to run something.
 */
export type CommandGroup = "File" | "Edit" | "Selection" | "Arrange" | "Move" | "View" | "Help";

export interface Chord {
  /** `KeyboardEvent.key`, lower-cased ("a", "arrowleft", "?", "]"). Several keys may trigger one command. */
  keys: readonly string[];
  /** Ctrl on Windows/Linux, Cmd on Mac. */
  mod?: boolean;
  /** true = Shift required, false = Shift must not be held, undefined = don't care. */
  shift?: boolean;
}

export interface EditorCommand {
  id: string;
  label: string;
  group: CommandGroup;
  chords: readonly Chord[];
  /** Shown in the help dialog; defaults to a rendering of `chords[0]`. */
  display?: readonly string[];
  /** Whether holding the key should repeat the command (nudging does; duplicating must not). */
  repeat?: boolean;
  run: (store: EditorStore) => void;
}

const nudge = (dx: number, dy: number, big: boolean): ((s: EditorStore) => void) => (s) => nudgeSelection(s, dx * (big ? 10 : 1), dy * (big ? 10 : 1));
const arrows = [
  ["Left", -1, 0],
  ["Right", 1, 0],
  ["Up", 0, -1],
  ["Down", 0, 1],
] as const;

export const COMMANDS: readonly EditorCommand[] = [
  {
    id: "save",
    label: "Save now",
    group: "File",
    chords: [{ keys: ["s"], mod: true, shift: false }],
    // Writes to this device now and, if the design is linked to a .tbcs file, to that file too (see lib/tbcs/actions.ts).
    run: (s) => void files().then((m) => m.saveNow(s)),
  },
  { id: "saveAs", label: "Save as .tbcs file…", group: "File", chords: [{ keys: ["s"], mod: true, shift: true }], run: (s) => void files().then((m) => m.saveAs(s)) },
  { id: "exportTbcs", label: "Download a .tbcs copy", group: "File", chords: [], run: (s) => void files().then((m) => m.exportCopy(s)) },
  { id: "syncCloud", label: "Sync with Google Drive", group: "File", chords: [], run: (s) => void import("@/lib/sync/actions").then((m) => m.syncCurrent(s)) },
  { id: "openFile", label: "Open .tbcs file…", group: "File", chords: [{ keys: ["o"], mod: true, shift: false }], run: () => void files().then((m) => m.openFromPicker()) },
  { id: "copy", label: "Copy", group: "Edit", chords: [{ keys: ["c"], mod: true, shift: false }], run: copySelection },
  { id: "cut", label: "Cut", group: "Edit", chords: [{ keys: ["x"], mod: true, shift: false }], run: cutSelection },
  { id: "paste", label: "Paste", group: "Edit", chords: [{ keys: ["v"], mod: true, shift: false }], run: pasteClipboard },
  { id: "duplicate", label: "Duplicate", group: "Edit", chords: [{ keys: ["d"], mod: true, shift: false }], run: duplicateSelection },
  { id: "delete", label: "Delete", group: "Edit", chords: [{ keys: ["delete", "backspace"] }], display: ["Delete", "Backspace"], run: deleteSelection },
  { id: "undo", label: "Undo", group: "Edit", chords: [{ keys: ["z"], mod: true, shift: false }], run: (s) => s.getState().undo() },
  {
    id: "redo",
    label: "Redo",
    group: "Edit",
    chords: [{ keys: ["z"], mod: true, shift: true }, { keys: ["y"], mod: true, shift: false }],
    display: ["Mod+Shift+Z", "Mod+Y"],
    run: (s) => s.getState().redo(),
  },
  { id: "selectAll", label: "Select all", group: "Selection", chords: [{ keys: ["a"], mod: true, shift: false }], run: selectAll },
  { id: "deselect", label: "Deselect / leave group", group: "Selection", chords: [{ keys: ["escape"] }], display: ["Escape"], run: escapeSelection },
  { id: "group", label: "Group", group: "Arrange", chords: [{ keys: ["g"], mod: true, shift: false }], run: (s) => void groupSelection(s) },
  { id: "ungroup", label: "Ungroup", group: "Arrange", chords: [{ keys: ["g"], mod: true, shift: true }], run: (s) => void ungroupSelection(s) },
  { id: "forward", label: "Bring forward", group: "Arrange", chords: [{ keys: ["]"], mod: true, shift: false }], run: (s) => reorderSelection(s, "forward") },
  { id: "backward", label: "Send backward", group: "Arrange", chords: [{ keys: ["["], mod: true, shift: false }], run: (s) => reorderSelection(s, "backward") },
  { id: "front", label: "Bring to front", group: "Arrange", chords: [{ keys: ["]", "}"], mod: true, shift: true }], display: ["Mod+Shift+]"], run: (s) => reorderSelection(s, "front") },
  { id: "back", label: "Send to back", group: "Arrange", chords: [{ keys: ["[", "{"], mod: true, shift: true }], display: ["Mod+Shift+["], run: (s) => reorderSelection(s, "back") },
  ...arrows.flatMap(([name, dx, dy]) => [
    { id: `nudge${name}`, label: `Nudge ${name.toLowerCase()} 1 px`, group: "Move" as const, chords: [{ keys: [`arrow${name.toLowerCase()}`], shift: false }], repeat: true, run: nudge(dx, dy, false) },
    { id: `nudge${name}Big`, label: `Nudge ${name.toLowerCase()} 10 px`, group: "Move" as const, chords: [{ keys: [`arrow${name.toLowerCase()}`], shift: true }], repeat: true, run: nudge(dx, dy, true) },
  ]),
  // Commands without a key binding: still registered so menus and buttons share one entry point.
  {
    id: "crop",
    label: "Crop image",
    group: "Edit",
    chords: [],
    run: (s) => {
      const st = s.getState();
      const only = st.selectedIds.length === 1 ? st.project.pages.find((p) => p.id === st.activePageId)?.elements.find((e) => e.id === st.selectedIds[0]) : undefined;
      if (only?.type === "image" && !only.locked) st.setCropping(only.id);
    },
  },
  { id: "lock", label: "Lock / unlock", group: "Arrange", chords: [], run: toggleLockSelection },
  { id: "copyStyle", label: "Copy style", group: "Edit", chords: [], run: (s) => void copyStyle(s) },
  { id: "pasteStyle", label: "Paste style", group: "Edit", chords: [], run: (s) => void pasteStyle(s) },
  { id: "distributeH", label: "Distribute horizontally", group: "Arrange", chords: [], run: (s) => distributeSelection(s, "h") },
  { id: "distributeV", label: "Distribute vertically", group: "Arrange", chords: [], run: (s) => distributeSelection(s, "v") },
  ...(["left", "center", "right", "top", "middle", "bottom"] as const).map((mode) => ({
    id: `align-${mode}`,
    label: `Align ${mode}`,
    group: "Arrange" as const,
    chords: [] as readonly Chord[],
    run: (s: EditorStore) => alignSelection(s, mode),
  })),
  {
    id: "zoomIn",
    label: "Zoom in",
    group: "View",
    chords: [{ keys: ["=", "+"], mod: true }],
    display: ["Mod+="],
    run: (s) => {
      const st = s.getState();
      const z = nextZoom(zoomOf(st), 1);
      if (z) st.setZoom(z);
    },
  },
  {
    id: "zoomOut",
    label: "Zoom out",
    group: "View",
    chords: [{ keys: ["-", "_"], mod: true }],
    display: ["Mod+-"],
    run: (s) => {
      const st = s.getState();
      const z = nextZoom(zoomOf(st), -1);
      if (z) st.setZoom(z);
    },
  },
  { id: "zoom100", label: "Zoom to 100%", group: "View", chords: [{ keys: ["1"], mod: true }], run: (s) => s.getState().setZoom(1) },
  { id: "toggleSidebar", label: "Show or hide the side panel", group: "View", chords: [{ keys: ["\\"], mod: true, shift: false }], display: ["Mod+\\"], run: () => useWorkspace.getState().toggleSidebar() },
  { id: "toggleInspector", label: "Show or hide properties", group: "View", chords: [{ keys: ["\\", "|"], mod: true, shift: true }], display: ["Mod+Shift+\\"], run: () => useWorkspace.getState().toggleInspector() },
  { id: "focusMode", label: "Focus mode", group: "View", chords: [{ keys: ["."], mod: true }], display: ["Mod+."], run: () => useWorkspace.getState().toggleFocus() },
  { id: "togglePages", label: "Show or hide the page strip", group: "View", chords: [], run: () => useWorkspace.getState().togglePageStrip() },
  {
    id: "fullscreen",
    label: "Full screen",
    group: "View",
    chords: [],
    run: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()),
  },
  { id: "resetLayout", label: "Reset workspace layout", group: "View", chords: [], run: () => useWorkspace.getState().resetLayout() },
  { id: "fit", label: "Fit to screen", group: "View", chords: [{ keys: ["0"], mod: true }], run: (s) => s.getState().fitToScreen() },
  { id: "help", label: "Keyboard shortcuts", group: "Help", chords: [{ keys: ["?"] }], display: ["?"], run: (s) => s.getState().setShortcutsOpen(!s.getState().shortcutsOpen) },
];

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat?: boolean;
}

/** Find the command for a key press, or undefined. Alt combinations are never claimed (OS/browser own them). */
export function matchCommand(e: KeyLike): EditorCommand | undefined {
  if (e.altKey) return undefined;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  return COMMANDS.find((c) =>
    c.chords.some((ch) => ch.keys.includes(key) && Boolean(ch.mod) === mod && (ch.shift === undefined || ch.shift === e.shiftKey) && (!e.repeat || c.repeat)),
  );
}

/** "Mod+Shift+Z" → "Ctrl+Shift+Z" or "⌘⇧Z". */
export function formatKeys(combo: string, mac: boolean): string {
  const parts = combo.split("+");
  if (!mac) return parts.map((p) => (p === "Mod" ? "Ctrl" : p)).join("+");
  const sym: Record<string, string> = { Mod: "⌘", Shift: "⇧", Alt: "⌥", Delete: "⌦", Backspace: "⌫", Escape: "Esc" };
  return parts.map((p) => sym[p] ?? p).join("");
}

const KEY_LABEL: Record<string, string> = { arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓" };

/** Combination(s) to show for a command. */
export function displayCombos(c: EditorCommand): string[] {
  if (c.display) return [...c.display];
  return c.chords.slice(0, 1).map((ch) => {
    const key = ch.keys[0]!;
    const k = KEY_LABEL[key] ?? (key.length === 1 ? key.toUpperCase() : key[0]!.toUpperCase() + key.slice(1));
    return [ch.mod ? "Mod" : "", ch.shift ? "Shift" : "", k].filter(Boolean).join("+");
  });
}

export const isMacPlatform = (): boolean => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
