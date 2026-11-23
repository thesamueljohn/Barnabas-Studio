# V3 Upgrade Plan

Upgrade, not a rebuild. Existing data is never cleared or overwritten; Milestone 1 changes no persisted project/asset schema.

## Milestone status
| # | Milestone | Status |
|---|-----------|--------|
| 1 | Audit + Appearance (tokens, themes, accent, density, motion, palette, workspace layout) | Done, awaiting review |
| 2 | Google Fonts library | Not started |
| 3 | Native `.tbcs` files | Not started |
| 4 | Local-first hardening + storage providers / Google Drive | Not started |
| 5 | Expanded exports + polish | Not started |

## Phase 0 audit

### Storage (where things live)
| Mechanism | Name | Contents | Source |
|---|---|---|---|
| IndexedDB (Dexie) | `barnabas-studio` v4 | tables below | `src/lib/persistence/dexie/` |
| ↳ `projects` | index id, kind, updatedAt, name | full project document in `doc` (designs + user templates) | `ProjectRepository` |
| ↳ `assets` | index id, kind, createdAt | Blob rows: uploaded images, uploaded fonts, bg-removed results | assets repo |
| ↳ `thumbnails` | id | page thumbnails | |
| ↳ `brandKits` | id | one Brand Kit document | `BrandKitRepository` |
| ↳ `bulkJobs` | id | bulk jobs (reference template by id; per-row overrides) | |
| Cache API | `barnabas-shell-<buildId>` | offline app shell (production only) | `scripts/sw.template.js` |
| Cache API | `barnabas-bgremoval-v1` | hash-checked ONNX runtime/model | `lib/bgremoval/` |
| localStorage | `tbcs.appearance`, `tbcs.workspace` | UI preferences only (new in M1) | |

- Autosave: debounced 800 ms through `ProjectRepository.save`, with a visible save status. Ctrl+S (new) flushes immediately.
- `navigator.storage.persist()` is requested once the service worker is ready; Settings → Storage shows real usage/persistence/counts (read-only).
- The ~5.4 MB seen in DevTools on localhost:3000 is this IndexedDB plus caches for that origin. Data is per-origin: `localhost:3000` and the production origin do **not** share data.
- Nothing leaves the device: only same-origin fetches exist.

### Risks / recommendations
- Browser storage can be evicted or cleared by the user; a native file export (M3) and optional provider (M4) are the real backup.
- The disk of the dev machine was ~99% full during this work (non-project data), which caused ENOSPC and slow e2e runs. Free space before running `pnpm build`.
- Dev (`:3000`) and e2e (`:3100`) servers are separate origins, so tests never touch real projects.

### Theme / fonts / exports / offline
- Theme before M1: single light palette. Now semantic tokens, light/dark/system, accent, density, motion.
- Fonts: 10 bundled families (`next/font/local`) plus uploaded fonts as Dexie assets registered via FontFace. No Google Fonts library yet (M2).
- Exports: PNG, JPEG, ZIP only. PDF/SVG/WebP/.tbcs are M5/M3.
- Offline: production service worker; settings routes added to `SHELL_PAGES`.

## Milestone 1 — what was built
- `lib/appearance/`: OKLCH↔sRGB + WCAG contrast, preference model/sanitising, pre-paint boot script (no flash, corrupt storage falls back to defaults).
- Accent: 6 presets + custom hex. Lightness is fixed per theme and chroma capped, so contrast is guaranteed whatever is picked. Settings shows the contrast ratio.
- Settings → Appearance (theme, accent, density, motion, preview, reset) and Settings → Storage.
- Designs are never recoloured: the page is always document colours (verified by comparing exported pixels in light vs dark).
- Command palette (Ctrl/Cmd+K) built on the shared command registry; disabled commands show why.
- Workspace: resizable side/properties panels (pointer, keyboard, double-click reset), collapsible panels, page strip toggle, focus mode, full screen, View menu, remembered layout, Ctrl+S.

## Limitations / honest notes
- Canvas selection handles (Konva transformer, hover outline, crop layer) still use the fixed forest-green; they are not yet tied to the UI accent.
- Theme choice is per browser (localStorage), not synced across devices.
- Under a cold, low-disk dev server, two e2e tests (Settings navigation, remembered panel) timed out once; each passes when run alone.
- Not verified in this milestone: production build (`pnpm build`) — see report.
