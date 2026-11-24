# V3 Upgrade Plan

Upgrade, not a rebuild. Existing data is never cleared or overwritten; Milestone 1 changes no persisted project/asset schema.

## Milestone status
| # | Milestone | Status |
|---|-----------|--------|
| 1 | Audit + Appearance (tokens, themes, accent, density, motion, palette, workspace layout) | Done, awaiting review |
| 2 | Google Fonts library | Done, awaiting review |
| 3 | Native `.tbcs` files | Done, awaiting review |
| 4 | Local-first hardening + storage providers / Google Drive | Done in code, **Google side unverified** (see below); awaiting review |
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

## Milestone 4 — Local-first hardening and bring-your-own-storage

### Local-first (Phase 4)
- Save statuses are now exact: **Unsaved changes** (edited, autosave not started) → **Saving locally…** (write in flight) → **Saved locally** (only after the IndexedDB write succeeds) / **Not saved** (write failed, with retry). Cloud statuses are separate: Cloud sync pending (offline), Syncing…, Synced, Sync failed, Conflict detected, Newer version in cloud.
- Pending autosaves are flushed when the page is hidden or unloaded; closing the tab while saving is *failing* asks for confirmation.
- Local backup: Settings → Storage → "Back up all designs" (one ZIP, each design its own `.tbcs`) and "Restore from a backup" (adds copies; never overwrites). Brand Kit and bulk jobs are not in the backup.
- Safe migrations: database v5 (file links) and v6 (sync links, sync queue, provider credentials) are additive. A unit test opens a database created with the pre-V3 schema and checks every project, asset (including uploaded fonts), thumbnail, Brand Kit and bulk job survives.
- Existing from before: quota/usage and persistence reporting (Settings → Storage), `navigator.storage.persist()` request, offline opening via the service worker, assets as Blobs in IndexedDB. OPFS is not used; IndexedDB handles every case here.
- Crash recovery: not a separate journal. The window for lost work is the 800 ms autosave debounce, now closed by flushing on page hide/unload. A hard browser or OS crash inside that window can still lose the last edit. Not implemented: a "recover unsaved changes" prompt.

### Storage providers (Phase 5)
- `lib/storage/provider.ts`: typed `StorageProvider` interface (connection, connect, disconnect, list, metadata/revision, open, save, remove) and `ProviderError` with retryable codes. The editor and sync engine only know this interface. OneDrive, Dropbox or Supabase Storage would implement it.
- `lib/sync/`: pure engine (`decide`, `engine`) + browser glue. Per design it tracks the remote id, the last remote revision seen, the hash of the document at the last successful sync, last sync time and state, in the Dexie `syncLinks` table; a one-job-per-design retry queue (`syncJobs`) with back-off 15 s / 1 min / 5 min / 15 min / 30 min.
- Rules the engine enforces (unit-tested with an in-memory cloud): a push only happens when the cloud revision is unchanged since the last sync; cloud-only change → "Newer version in cloud" (never applied automatically); both changed → **Conflict** and nothing is overwritten; a deleted cloud copy is re-uploaded; offline/rate-limit/5xx are retried, auth failures are not and ask to reconnect; failures never touch the local design.
- Conflict choices (dialog): **Keep this device's version** (cloud keeps the old one in Drive's version history), **Use the Google Drive version** (a copy of the local design is kept first, "(before cloud restore)"), **Save both** (cloud version becomes a local design "(cloud copy)", this design gets its own new cloud file).
- Settings → Storage: default saving location (This device only / This device + Google Drive backup / Manual cloud saving), Google Drive card, sync status counts (pending, failures, conflicts, newer in cloud) with per-design rows and Resolve / Try again. Editor: cloud status next to the save status, File → "Sync with Google Drive", palette entries.
- Automatic backup: when enabled and connected, a backup is queued ~20 s after you stop editing and also retried when the browser comes back online and every minute.

### Google Drive (Phase 5.2)
- `lib/storage/google/`: OAuth 2.0 authorization-code flow **with PKCE (S256)** and a random single-use `state`, requesting only `https://www.googleapis.com/auth/drive.file`. No client secret exists anywhere in the app. The OAuth client ID is entered by the user in Settings (or `NEXT_PUBLIC_GOOGLE_CLIENT_ID` at build time); the redirect URI to register is shown in Settings.
- The app never fakes a connection: without a client ID the status is "Not set up" and Connect is disabled; the status becomes "Connected" only after Google returned a token with the Drive scope.
- Files live in an app-created "Barnabas Studio" folder, as `.tbcs` files. Tokens are stored in IndexedDB on this device (a browser cannot keep them more safely); access tokens refresh silently once, an expired sign-in with no refresh token shows "Reconnect".
- Disconnect removes the credentials from the device and asks Google to revoke the token.

### What was and was not verified
- Verified by automated tests that ran: PKCE vector, authorization URL (scope, S256, no secret), state/replay/expiry/denial handling, token exchange request shape, Drive REST operations (folder, upload, update, list, metadata, download, delete, trash, refresh-on-401, error mapping) against a fake Drive; the sync engine; conflicts; the queue; migrations; backup; and browser tests of the whole connect → sync → offline → conflict flows against mocked Google endpoints.
- **Not verified: any real Google account.** No Google credentials were available, so nothing has been exercised against real Google servers. Likely trouble spots to check first with a real client: (1) Google may demand a client secret for "Web application" clients even with PKCE: the app reports this and supports an optional token-exchange URL on your own server; a "Desktop app" client needs none; (2) `about` user info may not be returned under `drive.file` (only the account label would be missing); (3) refresh tokens are only returned with `access_type=offline` + consent, which the request asks for.

### Limitations
- Choosing an existing Drive folder (Google Picker) is not implemented: with `drive.file` the app can only use the folder it creates itself. "Open existing .tbcs from Drive" works for files this app uploaded (list/open in the API layer) but there is no Drive file browser UI yet; use the downloaded `.tbcs` with Open.
- Only Google Drive is implemented (the local device is the base). No OneDrive/Dropbox/Supabase.
- Remote change detection uses Drive's file version; there is a small window between checking and uploading where another device could still write (Drive has no conditional-update header). The old version stays in Drive's history.
- Assets: a design's images and fonts travel inside its `.tbcs`, so every sync uploads the whole file (no delta uploads).
- Sync runs while the app is open; there is no background sync when the tab is closed.

## Milestone 5 — Exports, polish, final verification

### Export audit (before)
Only PNG and JPEG (single page) and ZIP (carousel pages, bulk). One renderer (`PageScene` on a detached Konva stage) is used by the editor, thumbnails and every export.

### Now
| Format | How | Notes |
|---|---|---|
| PNG | canvas | scale 1–3×, optional transparency |
| JPEG | canvas | scale 1–3×, quality High / Medium / Small file; no transparency |
| WebP | canvas | scale, quality, transparency. Hidden in browsers that can't encode it (the encoder's answer is checked, so a PNG is never returned under a WebP name) |
| SVG | `lib/export/svg.ts` | **True vector** for colour backgrounds, rectangles, ellipses, lines/arrows and text (live `<text>`, laid out by the editor's own layout, per-run weight/italic/underline/colour/highlight, shadows, rotation, opacity, layer order). Installed/uploaded fonts are **embedded**; built-in fonts are not (the dialog says so). Pages with pictures or picture backgrounds are **refused with an explanation** instead of exported wrongly. Justified text exports left-aligned. |
| PDF | `lib/export/pdf.ts` (own writer, no dependency) | One page per design page, multi-page for carousels, page size = design px at 96 dpi (1080 px → 810 pt). Each page is a lossless Flate-compressed picture rendered by the same renderer, so it is pixel-identical to the PNG. Text is **not selectable**; pages are opaque. |
| ZIP | JSZip | Several pages of any raster/SVG format: ordered `Name/Name-01.ext`… ; PDF is always one file. Bulk export also offers WebP. |
| `.tbcs` | File menu + a separate section in the export dialog | An editable project, not a graphic; deliberately not in the format list. |

- Dialog checks: scale limits, SVG support per page in scope, and a warning when a used font isn't installed ("exports in a fallback font, install it first").
- Dimensions, colours, transparency, page order, file names/extensions and ZIP layout are asserted by unit and browser tests (see below).

### Limitations (honest)
- SVG is not a general "export anything as vector": pictures, crops, filters and photo frames can't be represented, so those pages use PNG/WebP/PDF. Built-in fonts are not embedded in SVG (needs those fonts installed to look identical elsewhere); text positions come from the editor's layout so line breaks match, but exact glyph rendering depends on the viewer.
- PDF is raster by design (fidelity first). A vector/selectable-text PDF would need font subsetting and is not implemented. Large carousels at 3× use a lot of memory (each page is held as raw pixels while building the file).
- Colour management: PDF/PNG/JPEG/WebP are sRGB; no CMYK or print profiles.
- PDF page size assumes 96 dpi; print size is therefore a convention, not a set physical size.

### Documentation added
- `FUTURE_INTEGRATIONS.md`: Postiz publishing-desk architecture note and the collaboration-readiness note. Nothing for either is implemented.

### Final verification
See the report for the exact commands that were run and their results.
