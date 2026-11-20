# Barnabas Studio

*Design once. Create endlessly.*

A local-first, Canva-style design editor with bulk generation and export, built first for The Barnabas Commission (TBC). Everything runs in the browser and persists to IndexedDB; no accounts or API keys are needed.

> **Status: Phase 1 of 5 (Foundation).** See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## What works today (Phase 1)

- **Dashboard** – create designs from size presets or a custom size, search, filter by type, rename, duplicate, delete (with confirmation). Loading, empty and error states.
- **Persistence** – projects are validated with Zod, versioned for schema migrations, and stored in IndexedDB through a repository interface (swap in Supabase later).
- **Editor shell** – `/design/[id]`: inline-editable name, autosave with Saved/Saving/Not-saved status, undo/redo (Ctrl+Z / Ctrl+Shift+Z), zoom + fit-to-screen (Ctrl+0, Ctrl+wheel), page background colour, multi-page navigation strip, not-found and corrupted-document states.

Panels for features that don't exist yet say which phase delivers them instead of showing fake controls. There is no canvas element editing, snapping, uploads, templates, bulk generation or export yet.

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
