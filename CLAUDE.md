# Barnabas Studio — contributor notes

**Read `AGENTS.md` first**: this is Next.js 16 with breaking changes. Check `node_modules/next/dist/docs/` before using a Next API. `next.config.ts` enables `cacheComponents` and `partialPrefetching`, so route params must be consumed inside `<Suspense>` (see `src/app/design/[id]/page.tsx`).

## Commands
`pnpm dev` · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm test:e2e` · `pnpm build` (details in README).

## Architecture rules
- `src/lib/document/` – Zod schema is the single source of truth for types. Persisted documents go through `migrateAndValidate`. Changing the schema means bumping `CURRENT_SCHEMA_VERSION` and adding a step in `migrations.ts`.
- `src/lib/persistence/` – UI code talks only to `ProjectRepository` (`repository.ts`). Dexie lives in `dexie/`; construct via `getProjectRepository()`.
- `src/lib/editor/` – all document changes are **pure commands** (`(project) => project`) run through `store.dispatch`, which records history and schedules autosave. Never mutate the project in place. Use `coalesceKey` for continuous input (colour pickers, sliders). View state (zoom) is not in history.
- `src/components/editor/` – one component per file; read store state with `useEditor(selector)` using narrow selectors.
- Element order in `page.elements` is z-order (index 0 = bottom).
- **Canvas perf rule**: pointer-move updates go straight to Konva nodes (see `components/canvas/canvas-stage.tsx`); the store is only written on drag/transform *end*. Guides/marquee/readout are imperative (`guides.ts`), never React state. Handlers read live state from the store, not render-time closures.
- **One renderer**: `PageScene` + `ElementNode` draw the editor, thumbnails and export. Visual config lives in `lib/canvas/nodeConfig.ts` / `imageFit.ts`. Don't fork rendering for exports.
- **Pure math lives in `lib/canvas/`** (`geometry`, `snapping`, `imageFit`) with unit tests. All distances are document units; convert screen px by dividing by zoom at the call site. Konva rotates about each element's top-left (x, y), and `rotatedBounds` mirrors that.
- Text elements auto-size vertically: `height` is measured from the Konva text and written back with `dispatch(..., { history: false })`.
- Assets (images/fonts) are binary rows in the Dexie `assets` store, referenced by id from documents. Never put blobs/data URLs in project documents. New optional schema fields don't need a migration; breaking changes do.
- **Pages** are changed with the pure commands in `lib/editor/commands/pages.ts` (insert/duplicate/delete/move). `activePageId` is reconciled by the store after every dispatch/undo/redo, so never leave it dangling. Commands never mutate pages, so page object identity means "unchanged" (page thumbnails rely on it).
- **Templates** (`lib/templates/`): starters are code (`starters.ts` via `builder.ts`), not data files; each `build()` returns fresh ids. User templates are ordinary projects with `kind: "template"`. Always copy through `designFromTemplate` / `pagesFromTemplate` so a template is never edited in place. Starters use only bundled font labels and no images.
- **Brand Kit** (`lib/brand/`): one validated document in the Dexie `brandKits` table, behind `BrandKitRepository`; read/write via the `useBrandKit` store and pure `commands.ts`. It starts empty on purpose: never seed it with invented TBC colours/logos. Logos are upload-library asset ids.
- **Bulk** (`lib/bulk/`): text-only `{{variables}}`. `generateVariation` is pure (measuring is injected; `measure.ts` is the only Konva part). A job (`job.ts`, Dexie `bulkJobs`) references the template project by id; per-variation edits are `overrides` keyed by row id and never rewrite imported data. Export goes through `exportBulk`, which renders with the same `renderPageToBlob` as everything else.
- **Shortcuts** (`lib/editor/shortcuts.ts`): add a command to `COMMANDS` and it gets its key binding, the `?` dialog entry and a reusable `run(store)`. Never add another global `keydown` listener for editor commands; `use-editor-shortcuts.ts` owns them (and skips text fields/dialogs). **Groups** are an optional `groupId` on elements (same page only, no nesting); selection expands to whole groups in canvas handlers, while the Layers panel selects single elements.
- Tests can observe canvas-drawn guides via `data-guides` on the Konva container.
- Editor route is client-only (`next/dynamic` with `ssr:false` inside a Client Component).

## UI conventions
- shadcn components here are the Base UI variant (`@base-ui/react`): use the `render` prop instead of `asChild`.
- No fake controls: unbuilt features show a "Phase N" notice.
- Don't invent TBC branding (logo, exact colours); those come from user uploads in the Brand Kit.
- Never report tests as passing unless they were actually run.

## Fonts
Fonts are self-hosted via `next/font/local` (`src/lib/fonts/catalog.ts` for the canvas, `ui.ts` for the app chrome). Do **not** use `next/font/google`: it downloads at build time and breaks offline/blocked-network builds. The font loader needs fully literal arguments (no spreads, helpers or loops). To add a family: copy its latin `.woff2` files and `LICENSE` into `src/lib/fonts/files/<name>/` and add a literal `localFont` block. Never rename an existing catalog `label` (documents store it).
