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

## Phase 3 — Templates and carousels ✅ (with gaps listed below)
- [x] Page commands (add, duplicate, delete, reorder) as pure, undoable commands; active page follows deletes/undo; page strip with live thumbnails, buttons and drag-to-reorder
- [x] 9 original starter templates from editable layers (3 quote layouts named in the brief, Bible verse, announcement, event invitation, social quote, key takeaways, 5-page teaching carousel)
- [x] Template gallery `/templates`: category filter, search, multi-page preview, "Use" makes an independent copy
- [x] Save as template (kind `template`, thumbnail copied), "Use as new design", and an editor Templates panel that adds same-size templates as pages
- [x] Brand Kit `/brand` (Dexie v3 `brandKits`, Zod-validated): colours, heading/body fonts, logos (from the upload library), text styles; editor Brand panel (apply colour/style, add text, place logo); brand swatches beside every colour field
- [x] Tests: unit (page commands, templates validity/independence, brand commands, repository, applying brand settings) and e2e (page management + persistence, gallery, use/save/use-as-new, panel add + undo, brand colours/text styles/logos/corrupted kit)

Not done (carry forward / by design):
- The three TBC-inspired layouts are generic compositions: **reference graphics were not available**, so they are not matched to TBC's real designs. Restyle when the references are supplied.
- No resizing of a template onto a different canvas size; no template categories/tags editing; no template rename/delete outside the dashboard-style card menu.
- One Brand Kit per browser; no import/export; no brand-locked "apply kit to whole design" action.
- Pages can't yet be dragged between designs; page thumbnails are not cached across reloads.

## Phase 4 — Bulk generation ✅ (with gaps listed below)
- [x] `{{variables}}` found in text layers; pure fill; Bulk Create panel in the editor to add placeholders and start a job
- [x] Papa Parse import (paste / file / JSON), limits, warnings, header cleaning, CSV template; auto column mapping + manual mapping; file-name column
- [x] Text-fit rules from real Konva measurements (off-page, overlap, growth hint), shown per variation and in export
- [x] Persisted bulk jobs (Dexie v4 `bulkJobs`, Zod-validated): rows, mapping, per-variation edits, skips; `/bulk` list and `/bulk/[id]`
- [x] Preview grid (paginated, attention filter), per-variation edit dialog, skip/reset, open as a design
- [x] ZIP export with progress, cancel, per-row failure reporting; carousel batches as a folder per row
- [x] Tests: unit (variables, parsing, mapping, fit rules, generation, job commands, names, repository, export incl. failure/cancel) and e2e (full flow with edit/skip/export ZIP contents, reload persistence, JSON + unmapped, no variables, carousel batch, deleted template)

Not done (carry forward / by design):
- Image variables (`variable` on image layers exists in the schema but nothing uses it yet); no per-row font/colour changes.
- No automatic "shrink text to fit"; fit is reported, and fixed by editing text or the template.
- ZIP is assembled in memory; no streaming for very large batches. Cancel works between designs, not mid-render.
- Job doesn't snapshot the template: deleting the design strands the job (reported clearly).

## Phase 5 — Refinement ✅
- [x] Accessibility: axe-core WCAG A/AA checks over every page, panel and dialog (fixed: unnamed busy regions, label/visible-text mismatches on template, text, brand and bulk controls, unfocusable scroll regions); keyboard-only e2e; reduced-motion CSS
- [x] Performance measured on a production build (drag at 300 elements, 500-row bulk, 500-design export); numbers recorded in the README. No speculative optimisation was needed
- [x] Test suite finished: unit 150, e2e 45 (incl. a11y, keyboard, reduced motion), all also run against `next start`
- [x] Docs: README (accessibility, performance, production run, shortcuts, limitations), CLAUDE.md, this plan

Remaining ideas (not MVP): virtualised Layers list; screen-reader exposure of canvas text; image variables in bulk; streaming ZIP; group/ungroup and rich text; resize design; template resizing; Publishing Desk (never auto-publish) behind a server boundary.

## Later (not MVP)
Publishing Desk via Postiz's public API behind a server-side boundary; never auto-publish.
