# V3 Upgrade Plan

Upgrade, not a rebuild. Existing data is never cleared or overwritten; Milestone 1 changes no persisted project/asset schema.

## Milestone status
| # | Milestone | Status |
|---|-----------|--------|
| 1 | Audit + Appearance (tokens, themes, accent, density, motion, palette, workspace layout) | Done, awaiting review |
| 2 | Google Fonts library | Done, awaiting review |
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

## Milestone 2 — Google Fonts

**How it works**
- `lib/fonts/google/catalog.ts`: a curated static index of 106 popular families (name, category, weights, italics). Browsing and searching need **no network**. `scripts/verify-google-catalog.mjs` checks every entry against Google's live CSS API (all 106 passed on the day it was written).
- Installing is always an explicit click. It fetches one CSS file from `fonts.googleapis.com` and the woff2 files from `fonts.gstatic.com` (no credentials, no referrer, no API key, no paid service), validates them, and stores each face as a `font` asset in the existing IndexedDB `assets` table. After that the font works fully offline. Nothing from a design is ever sent; Google can see the user's IP address, and the library dialog says so before any download.
- Safety: only `https://fonts.gstatic.com/` woff2 URLs are accepted; magic-byte sniffing; browser font parse before anything is stored; 2 MB per file, 24 MB per family, 40 files; all-or-nothing with rollback; a reinstall replaces the old faces only after the new ones are saved.
- Storage schema: additive optional fields on asset rows (`fontSource`, `fontWeight`, `fontItalic`, `fontSubset`, `fontUnicodeRange`). No Dexie version bump, no migration, existing uploaded fonts untouched (they simply have no `fontSource: "google"`).
- Documents still store only the font family name, so there is no document schema change.
- Faces are registered with real weight/style descriptors, so 400/700/italic pick the true face instead of faux bold. Installed/removed fonts trigger a re-measure so canvas text redraws correctly.
- Licensing: the dialog states that Google Fonts are open source (mostly SIL OFL, some Apache 2.0 or Ubuntu Font License), links each family to its Google Fonts page for the exact licence, and Settings → Fonts shows the same link. Uploaded fonts remain the user's responsibility (notice kept).
- Missing fonts: a banner in the editor lists fonts the design uses that this device doesn't have. Google families get an "Install from Google Fonts" button; unknown ones tell the user to upload a font with that name. Text keeps its font name and shows a fallback meanwhile; the warning is dismissible.
- UI: font library dialog (palette command "Open font library", Text panel button, "More fonts…" under every font picker), Settings → Fonts (installed families, size, licence link, remove; added to the offline shell), Settings → Storage counts Google families separately.

**Limitations (honest)**
- Only the Latin and Latin Extended character sets are installed. Cyrillic, Greek, Vietnamese, Arabic, CJK etc. are not downloaded yet.
- The catalog is a curated 106-family list, not all ~1,700 Google families. Adding families is a one-line change; a live full-catalog browser would need Google's metadata API (needs an API key), so it was deliberately not added.
- Families are installed with a fixed weight list from the catalog, not custom per-weight selection; no variable-font axes beyond weight.
- No font preview before install (a preview would require contacting Google while merely browsing).
- Installing needs a connection; offline the Install buttons are disabled with an explanation.
- Missing-font detection looks at text elements' family names (styled runs only vary weight/italic, not family). Exports of a design with missing fonts would use the fallback font; there is no export-time warning yet.
- E2E tests mock Google's two hosts with a bundled woff2, so the real-network path was verified only by the catalog script (CSS API) and not by an end-to-end install against Google in the browser.
