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

## Phase 2 — Real canvas editor (next)
Konva stage, text/shape/line/image elements, selection + transform, multi-select, smart snapping + guides (pure-math `lib/canvas/snapping.ts`, rotation-aware bounds), layers panel, text editing, uploads (Dexie `assets` table, SVG sanitising), custom fonts, copy/paste/duplicate/lock/hide/group, keyboard shortcuts, real thumbnails, PNG/JPEG export of a page.

## Phase 3 — Templates and carousels
Template gallery + original starter templates (3 TBC-inspired, rebuilt from editable layers — reference images needed then), save-as-template, multi-page controls (add/duplicate/delete/reorder), Brand Kit.

## Phase 4 — Bulk generation
Variables (`{{name}}`), CSV/paste/JSON import (Papa Parse), column mapping, preview grid, per-variation editing, text-fit warnings, ZIP export (JSZip) with progress and error handling, carousel batches.

## Phase 5 — Refinement
Accessibility, performance profiling, remaining test requirements, docs, production build.

## Later (not MVP)
Publishing Desk via Postiz's public API behind a server-side boundary; never auto-publish.
