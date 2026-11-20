# Barnabas Studio

*Design once. Create endlessly.*

A local-first, Canva-style design editor with bulk generation and export, built first for The Barnabas Commission (TBC). Everything runs in the browser and persists to IndexedDB; no accounts or API keys are needed.

> **Status: Phase 2 of 5 (Real canvas editor).** See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## What works today

**Dashboard & persistence (Phase 1)** – create from size presets or a custom size; search, filter, rename, duplicate, delete. Projects are validated with Zod, versioned for schema migrations, and stored in IndexedDB behind a repository interface (swap in Supabase later). Cards show a real preview of page 1.

**Canvas editor (Phase 2)**
- Konva canvas with a pasteboard, zoom (buttons, Ctrl+wheel, Ctrl+0), fit-to-screen, autosave and undo/redo.
- Add text (heading, subheading, body, quote), rectangles, rounded rectangles, circles, ellipses, lines and arrows by click or drag-and-drop.
- Select, marquee-select, shift-click; move, resize, rotate; multi-element move; lock, hide, duplicate, copy/paste (also across pages), delete, arrow-key nudging; layer order (forward/back/front/back, drag to reorder in the Layers tab); align to page or selection.
- **Smart snapping**: canvas centre lines, edges, optional safe margins, other elements' edges and centres, and equal spacing, with magenta guides and a live position/size readout. Uses rotated bounding boxes and a zoom-independent threshold. Toggle and tune it from the magnet button.
- **Text**: double-click to edit in place; font (10 bundled families, system fonts and your own uploads), size, weight, italic, underline, alignment, line and letter spacing, colour, shadow. Text reflows when resized from the side handles.
- **Images**: upload PNG/JPEG/WebP/SVG (content-sniffed, size-limited, large photos downscaled to 4096 px, SVGs sanitised). Reusable library persisted in IndexedDB. Fit/fill/stretch, zoom and pan inside the frame, corner radius, brightness, contrast, blur, black & white, replace image. Page background colour or image.
- **Custom fonts**: TTF/OTF/WOFF/WOFF2 validated by content and by actually loading them, stored locally, with licensing guidance in the UI.
- **Export**: PNG or JPEG, 1×/2×/3×, transparent PNG, current page or all pages (ordered ZIP in a folder named after the design). Rendered by the same scene code as the editor after fonts and images load; no handles or guides are ever included.

**Fonts** – the 10 bundled families (and the app's own UI fonts) are self-hosted from `src/lib/fonts/files/` (latin subset, SIL Open Font License; each folder includes its `LICENSE.txt`), so builds and exports never need Google to be reachable.

## Known limitations (Phase 2)

- **Not built yet from the brief:** group/ungroup, per-span rich text styling, text background highlight, "Resize design" and "Preview" in the top bar, Share. Templates, carousel page controls, Brand Kit and bulk generation are Phases 3–4.
- Text boxes auto-grow with their content, so nothing is silently clipped; explicit overflow warnings arrive with bulk generation.
- Edge snapping while *resizing* applies to unrotated selections; rotated elements resize freely (moving always snaps using rotated bounds).
- "Crop" is zoom + pan + fit inside the frame, not a free crop rectangle. SVGs are drawn as images (not recolourable).
- Pan by scrolling; there is no space-drag pan yet. Content outside the page is clipped in the editor, as in exports.
- Uploaded files are not garbage-collected when no design uses them; duplicated designs share the same uploaded assets.
- The editor's in-place text box is an HTML textarea, so line breaks while typing can differ by a pixel or two from the final canvas text.
- Data lives in this browser's IndexedDB; clearing site data deletes it. Stock "Photos" are not planned for the MVP.
- The Publishing Desk (Postiz integration) is deliberately absent from the MVP.

## Setup

Requires Node 20+ and pnpm.

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

## Commands

```bash
pnpm typecheck    # next typegen + tsc --noEmit
pnpm lint
pnpm test         # Vitest unit tests (fake-indexeddb)
pnpm test:e2e     # Playwright (starts its own dev server on :3100)
pnpm build
```

Playwright needs a browser once: `pnpm exec playwright install chromium`.
If you already have `pnpm dev` running (Next allows one dev server per folder), test against it with `E2E_BASE_URL=http://localhost:3000 pnpm test:e2e`.

## Known limitations

- Data lives in the current browser's IndexedDB only; clearing site data deletes it.
- Dashboard cards show a placeholder preview; real thumbnails arrive with the Phase 2 renderer.
- Stock "Photos" are intentionally not planned for the MVP (they need an external provider); use Uploads.
- The Publishing Desk (Postiz integration) is deliberately absent from the MVP.
