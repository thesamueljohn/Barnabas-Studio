# Implementation plan

Stack: Next.js 16 (App Router) · React 19 · TypeScript strict · Tailwind 4 · shadcn/ui (Base UI) · Zustand · Dexie · Zod · react-konva (Phase 2) · Vitest · Playwright.

## Phase 1 — Foundation ✅
- [x] Next.js scaffold, strict TS (`noUncheckedIndexedAccess`), shadcn/ui, design tokens (warm-gray neutrals, single green accent, Inter + Fraunces)
- [x] Document model (Zod), size presets, factories, migration framework
- [x] Dexie persistence behind `ProjectRepository`
- [x] Editor store: pure commands, undo/redo history with coalescing, debounced autosave with status
- [x] Dashboard: create / search / filter / rename / duplicate / delete
- [x] Editor shell: top bar, left rail + panels, workspace with fit/zoom, page strip, page properties
- [x] Unit tests (document, repository, store) and Playwright e2e (create → edit → reload → dashboard actions)

Not done in Phase 1 (by design): element editing, snapping, uploads, thumbnails, export.

## Phase 2 — Real canvas editor ✅ (with gaps listed below)
- [x] Pure math with tests: rotated bounds, snapping (centre, edges, margins, element edges/centres, equal spacing, edge-resize), image framing
- [x] Element schema (text, shape, line, image), factories, commands (insert/update/remove/reorder/align), selection, clipboard
- [x] Konva stage: select, marquee, multi-drag, transform, rotate, live text reflow, guides + readout, in-place text editing
- [x] Dexie v2: assets (images, fonts) and thumbnails; content sniffing, SVG sanitiser, downscaling, custom fonts
- [x] Panels: Elements, Text (+fonts), Uploads, Backgrounds; properties for text/shape/line/image; Layers tab; snap settings
- [x] Export: PNG/JPEG, scale, transparency, page/all pages → ZIP; dashboard thumbnails
- [x] Shortcuts: undo/redo, copy/paste/duplicate/delete, select all, nudge, layer order, escape, fit
- [x] Tests: unit (geometry, snapping, commands, assets, sanitiser, export helpers) and e2e (drag, resize, centre/edge snapping + guides, layers, undo, reload, text editing, uploads, SVG sanitising, background image, export pixels/size, ZIP, thumbnails)

Not done (carry forward): group/ungroup; per-span text styling and text highlight; "Resize design" and "Preview" in the top bar; free-form crop rectangle; snapping while resizing rotated elements; space-drag panning; asset garbage collection.

## Phase 3 — Templates and carousels
Template gallery + original starter templates (3 TBC-inspired, rebuilt from editable layers — reference images needed then), save-as-template, multi-page controls (add/duplicate/delete/reorder), Brand Kit.

## Phase 4 — Bulk generation
Variables (`{{name}}`), CSV/paste/JSON import (Papa Parse), column mapping, preview grid, per-variation editing, text-fit warnings, ZIP export (JSZip) with progress and error handling, carousel batches.

## Phase 5 — Refinement
Accessibility, performance profiling, remaining test requirements, docs, production build.

## Later (not MVP)
Publishing Desk via Postiz's public API behind a server-side boundary; never auto-publish.
