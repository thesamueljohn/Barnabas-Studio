# V3 Upgrade Plan

Upgrade, not a rebuild. Existing data is never cleared or overwritten; Milestone 1 changes no persisted project/asset schema.

## Milestone status
| # | Milestone | Status |
|---|-----------|--------|
| 1 | Audit + Appearance (tokens, themes, accent, density, motion, palette, workspace layout) | Done, awaiting review |
| 2 | Google Fonts library | Done, awaiting review |
| 3 | Native `.tbcs` files | Done, awaiting review |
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

## Milestone 3 — Native `.tbcs` project files

**Format (`lib/tbcs/format.ts`, `formatVersion` 1)** — a ZIP archive:
```
manifest.json    format "tbcs", formatVersion, app, createdAt, project summary,
                 assets[] {id, kind, name, mime, size, sha256, path, width/height, font{source,weight,italic,subset,unicodeRange}},
                 missingAssets[]
document.json    the project document (same Zod schema the app stores; migrated on open by `migrateAndValidate`)
assets/<id>.png|jpg|webp|svg   images the design uses (elements, page backgrounds, background-removal originals)
fonts/<id>.woff2|woff|ttf|otf  faces of the non-bundled fonts the design uses (Google Fonts and uploads)
```
- Versioning: `formatVersion` changes only for incompatible container changes (a file with a higher version is refused with a clear "saved by a newer version" message). Document changes ride on the document's own `schemaVersion` + migrations, so old files keep opening.
- Not included: Brand Kit, bulk jobs, thumbnails (regenerated), bundled and system fonts (recorded by name). Writing never fails because an asset is missing; it warns instead.

**Opening is treated as hostile input (`lib/tbcs/read.ts`)**: 300 MB file cap; ≤2000 entries; only `manifest.json`, `document.json`, `assets/<id>.<ext>`, `fonts/<id>.<ext>` are accepted (anything else, including `..`, absolute paths, sub-folders and `__MACOSX`, is refused); declared uncompressed sizes are checked before anything is inflated (60 MB per entry, 20 MB document, 600 MB total) so decompression bombs are rejected cheaply; every asset must match its recorded size and SHA-256 and its bytes must really be the declared image/font type (magic-byte sniffing); the document goes through the same validation as stored projects. Import (`lib/tbcs/import.ts`) re-sanitises SVGs, decodes rasters (rejects >16384 px), parses every font before storing it, and is all-or-nothing with rollback.

**Opening never overwrites**: a file always becomes a NEW design with new ids (its images are stored under new ids). Fonts already on the device are kept (with a warning); bundled families can't be redefined by a file.

**Saving**
- `Ctrl+S` always saves on this device (as before). If the design is linked to a file it rewrites that file too; if not, the toast honestly says only the device copy was saved.
- `Ctrl+Shift+S` / File → "Save as .tbcs file…": Chromium browsers use the File System Access API (the file handle is remembered in a new Dexie table `fileLinks`, schema v5, additive). Other browsers fall back to a download and don't pretend to be linked.
- File → "Download a .tbcs copy" works everywhere and never links.
- `Ctrl+O` / dashboard "Open .tbcs file" / dropping a file on the page / palette command open a file; File → "Recently saved files" lists the last files saved with Save As.
- Status label next to the save indicator: "<file> · file up to date" or "changes not in file". It compares project object identity (commands never mutate), so it is exact within a session; after a reload it falls back to timestamps.

**Limitations (honest)**
- "Open" imports a copy into the library; it does not edit the file in place. Reopening the same file twice makes two designs. If it was opened through a Chromium handle, the copy is linked to that file so Ctrl+S writes back to it.
- Writing to a remembered file needs the browser's permission; if it is declined the app says so and keeps the device copy.
- Not tested in a real native file dialog (automated tests can't drive it). The Save As / Ctrl+S flow is tested with a real origin-private-filesystem handle standing in for the picker, and the download / `<input type=file>` fallback with the real browser download.
- Font files inside a `.tbcs` carry the original font licences; the file doesn't re-state them.
- Brand Kit and bulk jobs aren't part of a project file (a Brand Kit export is a candidate for a later milestone).
- No encryption or password protection; the format is a plain ZIP on purpose, so it can be inspected and recovered by hand.
