# Future integrations (design notes only — nothing here is implemented)

This file describes how two later capabilities could attach to Barnabas Studio without reshaping it. **The Publishing Desk (Postiz) now exists for single posts (see README); the calendar view and bulk scheduling now exist too; approvals and editing posts from here are still future. No WebSocket, CRDT or multiplayer code exists in the app.**

## 1. Publishing Desk (Postiz)

[Postiz](https://postiz.com) would be the external publishing and scheduling engine. Barnabas Studio would not rebuild scheduling, calendars or social-network APIs.

```
Design Editor ─▶ Export Engine ─▶ Publishing Adapter ─▶ Postiz API
 (documents)     (lib/export)     (new module)          (user's own Postiz,
                                                         via a small server)
```

**What already exists and would be reused**
- **Export Engine**: `exportPages` / `renderPageToBlob` already produce finished PNG, JPEG, WebP, SVG and PDF files, one page at a time, with deterministic names and page order (carousels). A publishing adapter would call the same functions and receive `Blob`s; it must not fork rendering.
- **Provider abstraction**: `lib/storage/provider.ts` shows the pattern (a typed interface, `ProviderError` with retryable codes, credentials in a separate repository, a retry queue with back-off in `lib/sync/`). A `PublishingProvider` would follow it: `connection()`, `listChannels()`, `createDraft(post)`, `schedule(post, at)`, `status(postId)`.
- **Offline queue**: the Dexie `syncJobs` idea (one durable job per item, back-off, never lose local work) fits "queue this post while offline".

**What would be new**
1. A **server-side adapter** (a small service the user runs, or a Next.js route handler on their own host). The browser app never holds Postiz or social-network credentials. The adapter holds the Postiz API key and talks to the Postiz public API; the app authenticates to the adapter (for example with a per-user token the adapter issues). This keeps secrets off the device, which the local-first app cannot protect.
2. A `lib/publishing/` module separate from `components/editor/`: post model (caption, channel ids, scheduled time, attached export descriptors — not blobs), a drafts table (Dexie), and a Publishing Desk route (`/publish`) for the calendar, status, review/approval and bulk scheduling views. The editor only gets a "Send to Publishing Desk" action that stores *export settings*, so a post can be re-rendered from the live design.
3. **Explicit approval**: nothing is exported to an external service or posted without the user pressing a clearly labelled button for that specific post. Connecting a social account happens in Postiz's own OAuth, not in this app.
4. **Bulk**: the existing bulk pipeline already yields one design per spreadsheet row with stable names (`lib/bulk`); each variation could become one draft post, with captions from additional columns.
5. **Captions**: text generation, if wanted, belongs in the adapter or a separate optional module; no paid API is assumed by the core app.

**Open questions for later**: where the adapter runs; how it authenticates users; whether approvals live in Postiz or in Barnabas Studio; which social platforms the user's Postiz plan supports (carousels differ per platform).

## 2. Real-time collaboration (not now)

Cloud storage sync (Milestone 4) is **not** collaborative editing: it moves whole `.tbcs` files between one user's device and their own cloud, and detects (never merges) divergence. Simultaneous multi-user editing is a separate, much later project. Single-user reliability comes first.

**What already prepares the ground**
- **Stable ids**: projects, pages and elements all carry stable ids (`nanoid`) that survive duplication-with-new-ids, save/load and `.tbcs` round trips; a future operation log can address any element or page by id.
- **Commands are pure and separate from persistence**: every document change is a `(project) => project` command through `store.dispatch`; persistence is behind `ProjectRepository`. A future collaboration layer could serialise commands as operations without touching the canvas or storage.
- **Versioned documents**: Zod schema + `schemaVersion` + migrations, and a versioned container format (`formatVersion`). Peers on different app versions can be detected.
- **Storage abstraction**: `StorageProvider` and `SyncRepository` keep "where it lives" out of the editor. Per-design `remoteRevision` and a content hash already record "what version did I last agree on".
- **Revision signals**: `documentHash` (content hash) and the provider revision are the beginnings of revision metadata.

**Gaps a collaboration project would have to close** (deliberately not started): a per-element/page revision or Lamport counter; an operation log with causal ordering instead of whole-document snapshots; ownership and permissions metadata on documents; conflict *merging* at element level (today a conflict is resolved by choosing one whole version); presence; a server or peer transport. Because arrays in `page.elements` express z-order, a CRDT would need an ordered-sequence type for it.
