# Barnabas Studio

*Design once. Create endlessly.*

A local-first, Canva-style design editor with bulk generation and export, built first for The Barnabas Commission (TBC). Everything runs in the browser and persists to IndexedDB; no accounts or API keys are needed.

> **Status: all 5 phases complete (MVP).** See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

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

**Pages, templates and Brand Kit (Phase 3)**
- **Pages**: add, duplicate, delete and reorder (buttons or drag) from the page strip, with live thumbnails. Every page change is undoable and autosaved; a design always keeps at least one page.
- **Templates** (`/templates`): 9 original starters made of plain editable layers (three quote layouts, Bible verse, announcement, event invitation, social quote, key takeaways, and a 5-page teaching carousel). Browse by category, search, preview every page, then **Use** to get your own copy. The starters never change.
- **Save as template** (top bar) keeps a copy of the current design in *Your templates*; use its ⋯ menu for **Use as new design**. In the editor, the **Templates** panel adds same-size templates as new pages.
- **Brand Kit** (`/brand`): your colours, heading/body fonts, logos and text styles, stored in this browser. It starts **empty**: no brand colours or logos are invented. Colours show as swatches beside every colour field and in the editor's Brand panel (apply to the selection, or to the page background when nothing is selected); text styles can be added as new text or applied to selected text; logos are placed with one click.

**Bulk generation (Phase 4)** (`/bulk`)
- Put placeholders such as `{{quote}}` and `{{author}}` in any text layer (editor → **Bulk Create** panel can add them), then **Create bulk job**. Works with single designs and multi-page carousels.
- **Import** pasted CSV/TSV, a file, or JSON (array of objects) with Papa Parse; up to 500 rows, 5 MB; clear messages for empty/invalid data, ragged rows and truncation. A header-only **CSV template** can be downloaded.
- **Column mapping** is guessed by name (case/punctuation-insensitive) and editable; unmapped variables are flagged. Optionally name exported files after a column.
- **Preview grid** of every variation (paginated, drawn by the same renderer as export), with badges for text that doesn't fit and blank values; click one to edit its text (your data isn't changed), skip it, reset it, or **Open as a design** for full editing.
- **Text-fit warnings** measure real text: *runs off the page* and *now overlaps a layer that was below it* are flagged as problems; growth of more than 15% is a hint.
- **Export** all included variations to one ZIP (PNG/JPEG, 1–3×): numbered files, or one folder of pages per row for carousels. Progress, **Cancel** (nothing is downloaded), and per-row failures that don't stop the rest.
- Jobs are saved in IndexedDB (rows, mapping, edits, skips) and reopen where you left off. The job references the template design, so changes to the design show up in the job.

**Fonts** – the 10 bundled families (and the app's own UI fonts) are self-hosted from `src/lib/fonts/files/` (latin subset, SIL Open Font License; each folder includes its `LICENSE.txt`), so builds and exports never need Google to be reachable.

## Accessibility
- Automated axe-core checks (WCAG 2 A/AA rules) run in the e2e suite against the dashboard, templates, Brand Kit, bulk pages, the editor with every side panel, the Layers tab, and the Save-as-template, Export and bulk-variation dialogs. They currently report no violations.
- Keyboard: every control is a real button/input/select; add elements from the panels with Enter, nudge with arrows (Shift = 10 px), undo/redo, copy/paste/duplicate/delete, layer order, page add/duplicate/move/delete. The canvas itself is pixels, so elements can also be selected from the **Layers** list. Scrollable previews are focusable. Motion is minimised when the OS asks for reduced motion.
- Automated rules catch only part of accessibility. **Not yet done:** testing with a screen reader, canvas content is not exposed to assistive technology (text on the canvas is not announced), and drag-and-drop reordering has button alternatives for pages but layers can only be reordered by drag or the Ctrl+[ / ] shortcuts.

## Performance (measured)
Production build (`next start`), Chromium on the development machine:
- Dragging with 300 elements on a page: median frame 17 ms, p95 34 ms, worst 55 ms.
- Bulk: 500 imported rows computed and fit-checked in about 1.3 s; the first 24 previews draw in about 1.6 s; exporting all 500 designs at 1× took about 52 s (about 77 MB ZIP).
- The development server is several times slower (React dev checks); judge speed on a production build.
Known costs: opening the Layers tab with hundreds of layers takes close to a second (not virtualised); very large batches build the ZIP in memory.

## Run a production build
```bash
pnpm build
pnpm start        # http://localhost:3000
```
Everything is client-side and offline-capable apart from loading the app itself: there are no servers, API keys or accounts. Deploy the build anywhere that can run Next.js.

## Shortcuts
Press **?** in the editor for the full, generated list (or use the keyboard button in the top bar). Highlights: Ctrl/Cmd+C/X/V/D, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, Ctrl+G / Ctrl+Shift+G (group/ungroup), Ctrl+A, Delete, arrows (Shift ×10), Ctrl+] / [ for layer order. Mouse: Shift+click add/remove, Ctrl/Cmd+click pick underneath (click again to go deeper), Alt+drag duplicate, Shift+drag one axis, Space+drag pan, double-click to edit text or step into a group. Double-click a picture to crop it (non-destructive; Enter applies, Escape cancels). Photo frames in Elements can be filled by dropping an upload on them; paste or drop image files straight onto the canvas. Double-click text, select a word and use the formatting bar to make just that word bold, italic, underlined, coloured or highlighted. Select a picture and choose **Remove background** to cut out its subject on your device (see `BACKGROUND_REMOVAL.md`). Right-click for a context menu (only applicable actions). Distribute, aspect-ratio lock, copy/paste style and layer rename are in the properties and Layers panels. Shortcuts never act while you are typing in a field. See `V2_UPGRADE_PLAN.md` for details and limits.

## Working offline
After one online visit, a production build of the app opens, edits, saves and exports with no network at all, including background removal once its model has been stored. A status button (top right of the dashboard and editor) says whether the app copy is ready, and offers "Clear saved app copy" if anything ever looks stale. This is **off in `pnpm dev`** so development never serves stale code; use `pnpm build && pnpm start` to try it. Details and limits: `V2_UPGRADE_PLAN.md` (Phase 6). Offline browser test: `pnpm build` then `pnpm test:e2e tests/e2e/offline.spec.ts` (it starts and then kills its own server on port 3400).

## Known limitations

- **Not built yet from the brief:** group/ungroup, per-span rich text styling, text background highlight, "Resize design" and "Preview" in the top bar, Share. Image variables are not part of the MVP.
- Text boxes auto-grow with their content, so nothing is silently clipped; explicit overflow warnings arrive with bulk generation.
- Edge snapping while *resizing* applies to unrotated selections; rotated elements resize freely (moving always snaps using rotated bounds).
- "Crop" is zoom + pan + fit inside the frame, not a free crop rectangle. SVGs are drawn as images (not recolourable).
- Pan by scrolling; there is no space-drag pan yet. Content outside the page is clipped in the editor, as in exports.
- Uploaded files are not garbage-collected when no design uses them; duplicated designs share the same uploaded assets.
- The editor's in-place text box is an HTML textarea, so line breaks while typing can differ by a pixel or two from the final canvas text.
- **Templates:** the starters are generic compositions built from text, shapes and lines. The three quote layouts are *not* copies of any TBC graphic (no references were available), so they will need restyling to match once reference images are supplied. Templates can only be added to a design of exactly the same canvas size; use the gallery to start a new design at the template's size. There is no automatic resizing between sizes.
- **Brand Kit:** one kit per browser; no import/export yet. A logo is an upload-library image, so deleting that upload makes the kit show "File removed". If the stored kit is unreadable, the page reports it and offers Retry rather than overwriting it.
- **Bulk:** only *text* varies (no per-row images yet). Variable names are letters/digits/`_`/`-`. Very large batches at 3× can use a lot of memory because the ZIP is built in the browser; export in smaller batches if the tab slows. Editing a variation changes only the job, not your data file.
- Data lives in this browser's IndexedDB; clearing site data deletes it. Stock "Photos" are not planned for the MVP.
- The Publishing Desk sends posts (one or several pages) as a Postiz draft or scheduled post, from a design or from a bulk job (one post per variation, caption from a spreadsheet column). `/publish` has a month calendar that reads what Postiz holds. Approvals and editing/deleting posts from here aren't built; do that in Postiz.

> Hosting both apps (Vercel, Railway, keys): see [DEPLOYMENT.md](DEPLOYMENT.md).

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


## Google Drive: one-time setup for whoever deploys the app
Users just click **Connect Google Drive**; nobody types a client ID. The deployer registers one Google app and puts its (public) client ID in the build:

1. Google Cloud Console → create a project → **OAuth consent screen** (External) → add the app name and support email.
2. Scope: **`.../auth/drive.file` only** (non-sensitive). **Publish the app to Production**: in "Testing" mode only 100 named test users can sign in.
3. **Credentials → OAuth client ID → Web application.** Under *Authorized JavaScript origins* add the production origin (e.g. `https://studio.example.com`) and `http://localhost:3000` for development. No redirect URI is needed for the default pop-up flow.
4. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com` in the host's environment (and `.env.local` for dev), then rebuild.

Google's sign-in lasts about an hour; the app then shows **Reconnect** (one click, usually no prompts) while changes stay saved on the device. Advanced users can still supply their own client ID, or a token-exchange URL for long sessions, under *Settings → Storage → Advanced*.

## Install as a desktop app
Build and serve over **https** (or localhost), open the site in Chrome or Edge, and use *Settings → Desktop app → Install* (or the install icon in the address bar). Safari: Share → Add to Dock. The installed app opens in its own window, works offline, adds shortcuts (Templates, Bulk create, Brand Kit) and can open `.tbcs` project files when double-clicked (Chrome/Edge on desktop; the OS may ask which app to use the first time). Installation needs a production build: the service worker is off in development.

## Publishing Desk (Postiz): setup for whoever deploys the app
Barnabas Studio can hand finished pages to your team's [Postiz](https://postiz.com) (self-hosted or Postiz Cloud), which posts to the connected social accounts. It is off until the server has these three environment variables (server-only, never `NEXT_PUBLIC_`):

| Variable | Value |
| --- | --- |
| `POSTIZ_API_URL` | `https://api.postiz.com/public/v1` for Postiz Cloud, or `https://<your-domain>/api/public/v1` when self-hosted. Must be https (http only for localhost). |
| `POSTIZ_API_KEY` | Postiz → Settings → API key. Stays on the server. |
| `POSTIZ_REQUESTS_PER_HOUR` | Optional. Defaults to 30 (Postiz Cloud). Set a higher number only if your own Postiz allows it; bulk sends are sized against it. |
| `PUBLISH_TEAM_PASSCODE` | A passcode you share with the team. It unlocks the Publishing Desk for 8 hours on that browser. Changing it (or the API key) signs everyone out. |

Use: open a design → **Export → Send to Publishing Desk…**, unlock, tick the channels, write a caption, then save as a **draft** or **schedule** it. A summary line states exactly what will be sent, and nothing leaves the device until you press the button. Posts can't be sent "now" from here; schedule a few minutes ahead or publish the draft from Postiz. `/publish` lists what this device has sent.

**Calendar and bulk:** `/publish` shows a month view, loaded only when you press the button (one Postiz request). In a bulk job, step 6 sends each included variation as its own post to the ticked channels, with the caption taken from a column plus optional shared text, as drafts or scheduled at a start time and gap you choose. Because of the hourly limit it refuses a send that needs more than 28 requests (each variation uses its page count plus one), so about 14 single-page variations fit an hour; skip rows already sent and send the rest later. A rate-limit reply stops the run and says how many were not attempted.

**Running your own (forked) Postiz:** keep it a separate service and point `POSTIZ_API_URL` at it. Postiz is AGPL-3.0 (check the license file in the repo you fork), so if you modify and host it you must offer your modified source to its users. Keeping Barnabas Studio as its own app that only calls Postiz's API means Studio's code isn't pulled under that license. The 30-requests-an-hour figure below is Postiz Cloud's; on your own host raise it with `POSTIZ_REQUESTS_PER_HOUR` if your fork allows it.

Good to know: Postiz Cloud allows about 30 API requests an hour (each page is one upload, plus a few per post), images go up one at a time and must be under about 4 MB (the app switches to JPEG automatically if a PNG is too big), and supported channels are X, LinkedIn (profile and page), Facebook, Instagram, Threads, Bluesky, Mastodon and Telegram. Connecting social accounts happens inside Postiz. The Publishing Desk needs a server, so it works on the deployed site (and `pnpm dev`), not from the offline copy. Not verified against a real Postiz account yet: only against Postiz's published API spec and a fake server.
