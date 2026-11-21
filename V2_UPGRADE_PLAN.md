# Barnabas Studio V2 — upgrade plan and audit

Status legend: ✅ fully implemented and verified · 🟡 partially implemented · 🔴 implemented but broken · ⬜ not implemented · ❔ unable to verify.
"Verified" means an automated test exercises it (unit = Vitest, e2e = Playwright), not merely that a control exists.

**Baseline before this work** (commit `d96ca4d`): typecheck, lint and build clean; 150 unit tests; 45 e2e tests passing against a production server.

## Architecture (as inspected)
| Area | What exists |
|---|---|
| Canvas engine | react-konva. One renderer (`PageScene`/`ElementNode`) for editor, thumbnails and export. Stage handlers live in `components/canvas/canvas-stage.tsx`. |
| Document | Zod schema (`lib/document/schema.ts`), `CURRENT_SCHEMA_VERSION = 1`; optional fields need no migration. |
| State | Per-editor vanilla Zustand store; every change is a pure command through `dispatch` (history limit 100, coalescing, 800 ms autosave). |
| Assets | Dexie `assets` table (images, fonts), content-sniffed, SVG sanitised, 25 MB cap, downscaled to 4096 px. |
| Persistence | Dexie v4 behind repository interfaces (projects, assets, thumbnails, brand kit, bulk jobs). |
| Offline | Everything runs client-side and fonts are self-hosted, but there is **no service worker**: the app shell itself needs the network on first load and after cache eviction. |

## Feature audit
| Feature | Status | Relevant files | Evidence | Required action |
|---|---|---|---|---|
| Copy / paste / duplicate / select all / delete | ✅ | `lib/editor/actions.ts` | e2e `keyboard: delete, duplicate, copy/paste, nudge` | none |
| Undo / redo (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y) | ✅ | `store.ts`, `history.ts` | unit `store.test`, e2e undo tests | none |
| Arrow nudge (1 px / Shift 10 px) | ✅ | `actions.ts` | e2e nudge | none |
| **Cut (Ctrl+X)** | ⬜ → ✅ | `actions.ts` `cutSelection` | unit + e2e (this phase) | done |
| **Group / ungroup (Ctrl+G / Ctrl+Shift+G)** | ⬜ → ✅ | `lib/editor/groups.ts`, schema `groupId` | unit + e2e | done; nested groups deliberately unsupported |
| **`?` shortcuts reference** | ⬜ → ✅ | `shortcuts-dialog.tsx` | e2e | done |
| Centralised command system | 🟡 → ✅ | `lib/editor/shortcuts.ts`, `use-editor-shortcuts.ts` | unit (chord table, no clashes) | done: one listener, registry shared with buttons |
| Focus protection while typing | 🟡 → ✅ | `use-editor-shortcuts.ts` | e2e `shortcuts never hijack typing` | done (inputs, textareas, selects, contenteditable, open dialogs, native text selection) |
| Shift+click multi-select | 🟡 → ✅ | `canvas-stage.tsx` | e2e | was also triggered by Ctrl; now Shift only, group-aware, Shift+drag no longer deselects |
| **Ctrl/Cmd+click pick underneath** | ⬜ → ✅ | `lib/canvas/hit.ts` | unit (stack, cycling) + e2e | done; skips locked/hidden |
| **Alt+drag duplicate** | ⬜ → ✅ | `canvas-stage.tsx`, `insertCopiesBelow` | e2e (one undo step) | done: copies stay behind, one history entry |
| **Shift+drag axis lock** | ⬜ → ✅ | `hit.ts` `constrainAxis`/`restrictSnap` | unit + e2e | done |
| **Space+drag pan** | ⬜ → ✅ | `workspace.tsx` | e2e | done; pans by scrolling, so it only has an effect when the page is larger than the viewport |
| Double-click: text edit | ✅ | `canvas-stage.tsx` | e2e `text: add, edit in place` | none |
| Double-click: step into group | ⬜ → ✅ | `canvas-stage.tsx`, store `enteredGroupId` | unit + e2e | done; Escape steps out |
| **Double-click: image crop mode** | ⬜ → ✅ | `crop-layer.tsx`, `lib/canvas/crop.ts` | unit (geometry, round-trip) + e2e (handle drag, pan, Done/Enter/Cancel/Escape, export pixels) | done |
| Marquee selection | ✅ | `canvas-stage.tsx` | e2e | now group-aware |
| Snapping (centre, edges, margins, elements, equal spacing) | ✅ | `lib/canvas/snapping.ts` | unit + e2e | Phase 2 audit of rotated resize |
| Snapping while resizing rotated elements | ⬜ | — | README known gap | Not done: rotated elements resize freely (moving always snaps using rotated bounds). Documented limit |
| Alignment (6 modes), position/size/rotation inspector | ✅ | `properties/` | e2e | Phase 2: locked elements are now skipped, positions rounded to 2 dp |
| Snapping at other zoom levels | ✅ | `snapping.ts`, `canvas-stage.tsx` | e2e at 3 zoom levels (this phase) | none |
| **Aspect-ratio lock** | ⬜ → ✅ | `lib/editor/aspect.ts`, `position.tsx`, Transformer `keepRatio` | unit + e2e | done; per element, persisted; images default to locked |
| **Distribute horizontally / vertically** | ⬜ → ✅ | `commands/elements.ts` | unit + e2e | done (3+ unlocked, rotated bounds) |
| Layers: order, lock, hide | ✅ | `layers-panel.tsx` | e2e | |
| **Layer rename** | ⬜ → ✅ | `layers-panel.tsx`, `layerName` | unit + e2e | done; persists |
| **Locked elements protected** | 🟡 → ✅ | `actions.ts` `patchSelection`, align, distribute | unit + e2e | inspector edits, align and distribute used to move locked elements; fixed |
| Group indicators in Layers | ⬜ → ✅ | `layers-panel.tsx` | e2e | icon on grouped rows |
| Group resize keeps relative layout | ❔ → ✅ | Transformer | e2e (drag corner, check scale of members) | verified |
| **Context menu** | ⬜ → ✅ | `context-menu.tsx`, `lib/editor/menu.ts` | unit (menu model) + e2e | done; only applicable items, keyboard operable |
| **Copy / paste style** | ⬜ → ✅ | `lib/editor/style.ts` | unit + e2e | done (same element type only) |
| Image upload (file picker, drag-drop), reuse, replace | ✅ | `uploads-panel.tsx`, `lib/assets` | e2e | |
| **Paste image from clipboard** | ⬜ → ✅ | `use-editor-shortcuts.ts`, `images-import.ts` | e2e (synthetic paste event; not tested with the real OS clipboard) | done; also drag-and-drop of files from the desktop onto the canvas |
| **Non-destructive crop with frame resize, reset, restore original** | 🟡 → ✅ | schema `crop`, `imageFit.ts` | unit + e2e | done; the asset is never modified |
| **Image frames / masks (rect, rounded, circle, ellipse) + drop-to-fill** | ⬜ → ✅ | schema `frame`, `fillShapeWithImage`, `placeImage` | unit + e2e (drag onto frame, click-to-fill, inspector fill, circle export has transparent corners) | done |
| **Background removal (offline, on-device)** | ⬜ → ✅ | `lib/bgremoval/`, `background-section.tsx`, `public/models` | unit (maths, hashes, asset swap) + e2e with the real model (transparent result, export, undo, restore, cancel, offline with network blocked, failed download, corrupt file, no-Worker fallback) | done; see `BACKGROUND_REMOVAL.md` for model, licences and limits. WebGPU not used |
| Text: font, size, weight, spacing, align, colour, shadow, auto-height | ✅ | `text-props.tsx` | e2e | |
| **Partial text styling and highlight** | ⬜ → ✅ | `lib/text/` (runs, layout, dom), `rich-text.tsx`, `text-editor.tsx` | unit (runs, layout, DOM bridge, bulk placeholders) + e2e (style one word, export pixels, persist, undo, shortcuts) | done: bold, italic, underline, colour, highlight per word |
| **Text overflow warnings** | 🟡 → ✅ | `lib/text/overflow.ts`, `text-props.tsx` | unit + e2e | inspector warning when a box runs past the page; bulk fit checks now understand styled text |
| **Offline-first app shell (service worker), offline status, cache reset** | ⬜ → ✅ | `scripts/sw.template.js`, `build-sw.mjs`, `components/pwa/` | unit (the real worker source run against a faked environment: install, activate, cache-first, network-first, fallbacks, timeouts, what it leaves alone) + **e2e that kills the server** (reopen, edit, autosave, export, background removal, navigate, create, templates, not-found) | done; production builds only |
| IndexedDB persistence, offline export | ✅ | repositories, `lib/export` | e2e | export needs no network |

## Phase 1 — shortcuts and pointer modifiers (this milestone)
Implemented only what was missing or defective; no existing working code was replaced.

- `lib/editor/shortcuts.ts`: command registry (id, label, group, chords, `run(store)`), key matcher (Ctrl or Cmd, Alt never claimed, per-command repeat), key formatting for Windows/Mac.
- `components/editor/use-editor-shortcuts.ts`: the single `keydown` listener, replacing the inline one in `editor-shell.tsx`.
- Groups via an optional `groupId` on elements (no schema bump, old documents unchanged). Copies of a group form a new group.
- Pointer: Shift+click, Ctrl/Cmd+click cycling, Alt+drag duplicate, Shift+drag axis lock, Space+drag pan, double-click into a group.
- UI: Group/Ungroup buttons in Arrange, a Keyboard-shortcuts button in the top bar, and the `?` dialog (generated from the registry, so it cannot drift).

### Behaviour notes and limits
- Ctrl/Cmd+click picks individual elements (never a group): first click selects the top-most object under the pointer, each further click goes one deeper and wraps. On Mac, Ctrl+click is the system right-click, so use Cmd+click there.
- Alt+drag leaves a copy where the original was and carries the original with the pointer; it is one undo step.
- Space+drag pans by scrolling the pasteboard, so at "fit to screen" (nothing overflows) there is nothing to pan.
- Cut skips locked elements. Group needs two or more unlocked elements. Groups cannot be nested (grouping merges any group it touches).
- Mac keys are implemented (Cmd is treated like Ctrl) and unit-tested at the matcher level; they were not run on a Mac.

## Phase 2 — precision editing (this milestone)
Audit first: selection, marquee, snapping, align, inspector and layer order already worked and were left alone. Gaps found and fixed:
- Locked elements could still be moved by the inspector, Align and (new) Distribute: all now skip them (`patchSelection` lets only a change to `locked` through).
- New: distribute, per-element aspect lock, layer rename, copy/paste style, right-click menu, group markers in Layers.
- The context menu is generated from the same command registry as shortcuts/buttons (`lib/editor/menu.ts`), so nothing is menu-only.

### Behaviour notes and limits
- Aspect lock: corner-dragging a shape is now free unless it is locked (images stay proportional; hold Shift to toggle). Text keeps scaling proportionally from corners as before.
- Copy style copies visual properties only (colours, fonts, borders, filters, opacity), never position, size or content, and pastes only onto the same element type.
- Layers panel selects a single element even if grouped (that is how you reach one member without double-clicking on the canvas).
- Not done: snapping while resizing rotated elements; nested groups; alignment shortcuts.

## Phase 3 — advanced image editing (this milestone)
Audit first: upload (picker, uploads-panel drop), content sniffing, SVG sanitising, replace image, fit/zoom/pan sliders and filters already worked. Gaps closed:
- **Crop mode** (double-click, Crop button, context menu): the whole picture is shown dimmed under a bright window. Drag the picture to reposition it; drag the window's handles to resize the frame (proportional when aspect is locked, which is the default for images; Shift toggles). Done / Enter applies, Cancel / Escape discards, clicking outside applies, Reset restores the full picture.
- **Non-destructive**: a normalised `crop` rectangle on the element; the frame becomes the window so the visible pixels keep their on-canvas size and place. Inspector buttons: Reset crop, Restore original (also restores the picture's own proportions).
- **Frames**: rectangle, rounded, circle, oval masks on any picture (`frame` + `cornerRadius`), switchable in the inspector. Rendering stays vector-style (Konva clip), nothing is rasterised; export uses the same code.
- **Photo frames**: placeholder shapes in Elements. Dropping an upload on a shape or frame, clicking an upload while one is selected, or "Fill with image" in the shape inspector turns it into a picture in the same layer slot with the same geometry (one undo step).
- **Getting images in**: paste (screenshots/copied images) and dropping image files from the desktop, placed at the drop point or into a frame under it.
- Schema: optional `crop`, `frame` (image), `frame` flag (shape). No migration needed; old documents load unchanged (unit-tested).

### Behaviour notes and limits
- Crop applies to the picture's own frame; zoom/pan sliders still work inside a crop.
- Crop mode works on rotated pictures (the window offset is rotated into document space) but the window itself can't be rotated.
- Pasting uses the browser's paste event; the Ctrl+V key press itself is left to the browser so image files are visible, with a fallback to the editor's own clipboard when no paste event follows. The context-menu Paste only uses the editor's clipboard (browsers don't allow silent clipboard reads).
- Image frames clip with an ellipse/rounded rect; there is no custom-shape (star, heart, …) mask yet.
- Not tested: the real OS clipboard and real file drags from the desktop (both simulated with synthetic events).

## Phase 4 — offline background removal (this milestone)
Full write-up: `BACKGROUND_REMOVAL.md` (options evaluated, licences, pipeline, limits).
- **Chosen:** U²-Net *u2netp* (ONNX, Apache-2.0 repo; weight-licence caveat documented) on ONNX Runtime Web (MIT), WASM, in a Web Worker. **Rejected:** `@imgly/background-removal` (copyleft/commercial licence), RMBG (non-commercial weights).
- Model and runtime are served from this app's origin, hash-verified, stored in the Cache API and passed to the worker as bytes, so a run after first use makes no network request.
- Result is a new transparent PNG asset; the element keeps `bgRemoved.originalAssetId`, the upload is never modified, undo/redo works, export keeps transparency, Restore original swaps back.
- UI: progress with a first-use download notice, Cancel, before/after slider, "almost nothing kept/removed" warning, clear errors that change nothing.

### Limits
- Small model: soft edges, approximate hair/fine detail, one prominent subject only; verified by eye on three stock photos, not on a benchmark.
- No WebGPU path. ≈19 MB first-use download; the app shell is not yet offline-reloadable (Phase 6).
- The model file (4.6 MB) is committed under `public/models`; the engine (15 MB) is copied from `node_modules` at install/dev/build time and git-ignored.

## Phase 5 — typography (this milestone)
Audit first. Already worked: inline editing (textarea), font family (10 bundled + system + uploaded), size, weight, italic, underline, alignment, line and letter spacing, colour, shadow, text-box resizing (side handles reflow, corners scale), word wrapping, auto-height, export through the same renderer. Missing: partial styling, highlight, and any warning when text runs off the page.

**Design decision — runs, not hacks.** Konva's `Text` can't style parts of a string, so styled text is stored as `runs` (`{text, fontWeight?, italic?, underline?, color?, highlight?}`) next to the plain `text` (their joined text must equal it, otherwise runs are ignored). Elements without runs keep using Konva's own `Text`, so every existing design, template and bulk job renders exactly as before; only styled text uses the new renderer. The new renderer is `lib/text/layout.ts` (pure word-wrap over runs, injected measuring) drawn by one Konva shape, and the same layout code measures height for the editor, bulk fit checks and auto-sizing, so measured = drawn = exported.
- **Editing**: the textarea became a contenteditable (`text-editor.tsx`) so styled words are visible while you type. Select a word and use the formatting bar (Bold, Italic, Underline, colour, highlight, remove highlight, clear) or Ctrl/Cmd+B/I/U. With nothing selected the bar styles the whole text. Paste is plain-text only; Enter inserts a line break; Escape or Ctrl/Cmd+Enter or clicking away commits. Opening and leaving without changes makes no undo step.
- **Inspector**: "Clear partial formatting"; overflow warning ("runs 70px past the bottom of the page…").
- **Bulk**: `{{placeholders}}` inside styled text keep their emphasis when filled.
- **Fonts**: styled weights/italics are loaded before export.

### Behaviour notes and limits
- Per-word styling covers weight, italic, underline, colour and highlight. Per-word font family and size are not supported (the text box has one family and size).
- Justified alignment is drawn as left-aligned for styled text (plain text still justifies).
- A word's bold is a weight override: it relies on the family having a heavier weight (the bundled fonts do; a single-weight family such as Bebas Neue can only fake it).
- Highlight is drawn as a full-line-height block behind each styled piece, so adjacent highlighted lines touch.
- While editing, HTML line breaking and the canvas layout agree for normal text but can differ by a word on very narrow boxes or unbreakable strings; the canvas result is what exports.
- Not done: text-on-path, per-word shadows, lists, hyperlinks, spell check (disabled in the editor).

## Phase 6 — offline-first (this milestone)
Audit first: all data was already local (IndexedDB), fonts self-hosted, export and the background-removal model local, so the only missing piece was the **app itself**: without a network, reloading the page failed. Findings that shaped the design: Next's App Router fetches server payloads for navigation and `/design/[id]` is rendered per id on the server, so a plain "cache the pages" worker can't open arbitrary project URLs.
- **Service worker** (`public/sw.js`, generated at build time from `scripts/sw.template.js`, production only). Precaches every file of the build (`/_next/static`: scripts, styles, fonts) in a cache named after the build id, plus the home, templates, brand and bulk pages and two generic shells. Pages are **network-first** (4 s timeout), so online you always get the latest; offline `/design/<id>` and `/bulk/<id>` fall back to the shell, whose client code reads the real id from the address bar (`lib/pwa/route-id.ts`). A new build installs its own cache and the old one is deleted on activation, so stale code can't linger. It never touches POSTs, other origins, `/models`, `/vendor` (the app's own hash-checked cache handles those) or Next's RSC requests (when those fail the router falls back to a full navigation, which the worker serves).
- **No effect in development**: the worker isn't registered, so dev never serves stale code (tested).
- **Status and control**: a small indicator on the dashboard and editor top bar shows Offline / Works offline / Preparing, with a panel explaining app, background-removal-model and data status, and **Clear saved app copy** to recover from any stale state. Going offline/online shows a quiet toast. The page asks the browser for persistent storage.
- **Installable**: `manifest.webmanifest` plus a neutral monogram icon (no brand artwork invented).
- **Verified for real**: `tests/e2e/offline.spec.ts` starts a production server, uses the app online (create, style, cut out a background, which stores the model), then **kills the server** and cuts the network, and then reopens the design, edits it (autosaves), exports a PNG (checked pixel-wise), removes another background, moves between dashboard/design/templates/bulk/brand, creates a new design and uses a starter template, reloads, and sees "not found" for an unknown id.

### What "offline" does and doesn't mean
- **One online visit is required first** (and again after a new version is deployed, which is also when the old copy is replaced). There is no background sync or cloud copy: data lives in this browser only.
- The background-removal model (≈19 MB) is only stored after its first use; the status panel says whether it is ready.
- The worker waits at most 4 s for the network before using its copy, so a very slow connection may show the saved version.
- Browsers can evict site data under storage pressure or when the user clears it; persistent storage is requested but not guaranteed (Safari is the strictest).
- Offline use was tested in Chromium only, with the server killed; not on Safari, Firefox or mobile browsers, and not as an installed app.
- Tabs open during a deploy can request files of the previous build; Next recovers by reloading.

## Phase 7 — UX refinements (this milestone)
Audit first: shortcuts dialog, context menu, zoom readout, image-processing states, skeletons, empty states, and accessible tooltips (hover and keyboard focus) were already in place and were left alone. Added only what was missing:
- **Hover outline and cursors**: an unselected element under the pointer gets a light outline (dashed when locked), with a move cursor, or not-allowed for locked elements. No outline while dragging, typing, cropping, or over what is already selected. The outline is drawn imperatively like the guides.
- **Drop indicator**: dragging files or panel items over the page outlines the page with "Drop to add to this page" and clears on leave or drop.
- **Undo/redo feedback**: a brief "Undone" / "Redone" toast with a one-click way back; ordinary edits stay silent (they are told apart from undo/redo by which document state results).
- **Save problems**: a failed autosave shows one persistent toast with the reason and **Try again**, and a short "Saved again" when it recovers. A new `retrySave` re-writes the current document.
- **Zoom**: Ctrl/Cmd + `=`, `-`, `1` (and the existing `0`) with preset steps; the percentage is now a button to jump to 100%; all appear in the `?` reference.
- **Handles and thumbnails**: slightly larger transform handles; page thumbnails pulse until drawn.

### Limits
- Undo/redo toasts don't say *what* was undone (history entries have no labels).
- Handles are larger but there are no touch-specific gestures.

## Phase 8 — regression protection (this milestone)
Coverage against the brief's list, all executed:
- **Keyboard**: copy/paste/cut/duplicate, Alt+drag, Shift+click, Ctrl+click cycling, undo/redo, nudging, typing protection (`shortcuts.spec`, `keyboard.spec`, `typography.spec`, `shortcuts.test`).
- **Canvas**: snapping and guides incl. at 3 zoom levels and after keyboard zoom, marquee/multi-select, group resize, zoom coordinates, layer order (`editor.spec`, `precision.spec`, `polish.spec`, `snapping.test`, `geometry.test`).
- **Images**: upload, crop, masks/frames, background removal incl. restore and transparent export, offline (`editor.spec`, `images.spec`, `background.spec`).
- **Persistence**: save/reload, asset restoration, **undo/redo exactness** (a 19-step mixed session undone to the start and redone to the end, state compared exactly), and **documents from earlier versions** (a frozen Phase 2 fixture is validated, round-tripped, opened in the editor, edited, saved and exported; its deleted image stays a placeholder layer) (`regression.test`, `polish.spec`, `tests/fixtures`).
- **Offline**: a production build whose server is killed (`offline.spec`).

Known flakiness: when the whole browser suite runs against a dev server, a few tests occasionally time out on a cold compile or under load, and pass when re-run alone. Running against a production build is steadier. The disk running full once caused a burst of unrelated failures (`ENOSPC`); Playwright traces are now off to reduce writes.

## Remaining ideas (not scheduled)
Labelled undo history, touch gestures, snapping while resizing rotated elements, nested groups, per-word font size, WebGPU background removal, a second higher-quality segmentation model.
