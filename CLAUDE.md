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
- **Perf rule for Phase 2 canvas**: pointer-move updates go straight to Konva nodes; commit to the store on drag/transform end.
- Editor route is client-only (`next/dynamic` with `ssr:false` inside a Client Component).

## UI conventions
- shadcn components here are the Base UI variant (`@base-ui/react`): use the `render` prop instead of `asChild`.
- No fake controls: unbuilt features show a "Phase N" notice.
- Don't invent TBC branding (logo, exact colours); those come from user uploads in the Brand Kit.
- Never report tests as passing unless they were actually run.
