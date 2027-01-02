# Architecture: Taiyou's Manga Library

**Current implementation reference:** current master source and tests (reverify commit before changes).  
**Live application:** https://taiyous-manga-library.pages.dev/

This document describes the deployed architecture. Earlier scaffold-only descriptions are retained in dated reports and are not current.

## System overview

The Manga Library is an independently deployed React application with same-origin Cloudflare Pages Functions. Private manga catalogue and media are stored in the private Hugging Face dataset managed by the separate Manga Storage Controller.

- Browser application: React 18, TypeScript 7, Vite 8 (exact locked versions and release evidence in PROJECT_STATUS.md).
- Hosting and server boundary: Cloudflare Pages and Pages Functions.
- Private source: AdityaSreevatsaK/Taiyous-Manga.
- Private access: a dedicated Hugging Face OAuth client and encrypted HttpOnly session cookie for this origin.
- Personal state: versioned archive-local records plus independent private HF JSON Journal and synopsis overrides; no D1 dependency.
- Media ingestion, backups, migrations and original-media deletion: Manga Storage Controller, outside this repository.
- Shared Core and Novel Library: no runtime dependency.

## Runtime request and data flow

### 1. Catalogue

On initial application load, src/data/privateLibrary.ts makes one same-origin GET /api/library request. The Pages Function in functions/api/library.ts:

1. Checks production configuration and the encrypted owner session.
2. Verifies the signed-in identity is the configured owner and can access the private dataset.
3. Resolves the current immutable Hugging Face dataset revision.
4. Reads and validates the complete canonical data/library.json catalogue at that revision.
5. Returns the complete entries and revision with private no-store headers.

The browser validates the response again in src/domain/privateMediaContracts.ts and stores the complete catalogue in React state. Search, creators, publication status, tags, shelves, collections, sort order and advanced discovery are local filters over that in-memory snapshot. Normal catalogue views must not fetch metadata once per manga.

While the user is browsing the catalogue, App.tsx refreshes the catalogue on focus/visibility return and through a bounded 90-second timer, with a 60-second minimum between actual requests. Polling is paused while a chapter reader is open. Manual refresh uses the same single-catalogue path.

### 2. Covers

src/components/useMangaCoverArt.ts waits until artwork is prioritised or near the viewport (360px root margin). src/data/coverCache.ts:

- Deduplicates concurrent requests for the same manga/cover digest.
- Reads a bounded IndexedDB cache first.
- Requests a missing cover through GET /api/media/cover, with a shared FIFO limit of four simultaneous cold downloads per tab (matching Novel Library). Memory/IndexedDB hits bypass the queue; stale queued work is discarded on sign-out.
- Checks the returned MIME type, byte size and SHA-256 against the catalogue descriptor before persistent caching.
- Keeps a small session hot cache and a bounded IndexedDB cache (maximum 120 covers / 72 MiB).
- Clears private cover data on sign-out.

The API response itself is private and no-store. Browser-local cover caching is a deliberate performance optimisation, not private chapter offline support.

### 3. Chapter manifests and pages

A private chapter manifest is requested only when a chapter is opened or a direct reader bookmark is resolved. src/data/privateMedia.ts validates manga/chapter IDs, response revision and manifest membership.

For a selected private chapter, src/data/chapterPreloader.ts immediately queues every page in reading order with bounded concurrency (default 3, maximum 4). Only a small viewport window (three pages for normal portrait chapters, or up to 12 when short pages need more to fill the viewport) retains blob URLs or mounted images; downloaded and verified off-screen pages release their URLs and are fetched again on demand when visible. This bounds retained page sources independently of chapter length while preserving the chapter-wide validation pass. It does not bound total network transfer or guarantee low physical-device memory use (browser decode and extremely large images still need measured acceptance). Synthetic chapters instead resolve nearby pages as the reader scrolls. Page loading is actual media traffic, not catalogue metadata fetching.

The canonical private page fast path accepts the immutable revision and page descriptor already obtained from the authenticated catalogue/manifest. The browser validates manga → chapter → page membership before requesting it. The server validates the owner session, revision/descriptor format, safe ID-derived path, MIME, byte length and SHA-256 of the returned bytes. It deliberately does not re-resolve the moving main revision or refetch catalogue/manifest metadata for each canonical asset request; the supplied revision is immutable. Legacy requests without a pinned descriptor use the slower server-side catalogue/manifest membership path. Private API responses are no-store and the service worker excludes /api/*.

Chapter manifests are kept in memory only for the library revision last verified by /api/library. Once that revision changes, reopening a chapter fetches its manifest again instead of requesting pages from the superseded revision. The server's revision check is unchanged.

If the revision changes while a chapter is open, its page requests return 409. The reader then fetches the manifest once and continues only when the page list is identical; otherwise it asks the reader to open the chapter again. Connection failures and temporary server errors are retried up to three times per page (src/data/pageRetry.ts). Failed pages are retried when the browser comes back online, or with Retry all. Integrity and access failures are never retried automatically.

### 4. Personal data and analytics

Browser-local storage is intentionally separate from the private source catalogue:

- localStorage: per-manga progress, reader preferences, personal shelves, ratings, notes, tags, favourites, explicit chapter-completion markers, nested collections and usage analytics.
- IndexedDB: verified private cover blobs only.
- CacheStorage: public app shell and explicitly downloaded synthetic sample chapters.
- In-memory React state: active catalogue snapshot, current chapter manifests, current session and transient UI state.

Manual JSON backup/restore is available for archive-local data. It is a validated merge, not cloud synchronisation. The independent Journal and personal synopsis use private HF JSON via fixed paths, separate from source metadata. See MANGA_READING_JOURNAL.md for schemas, limits, guided import and backup. Journal fields are not automatically reconciled with archive-local state. Private original chapter pages are not stored as offline downloads.

### 5. Master Controls

MangaMasterControls is lazy-loaded when the bookmarkable /master route opens. It contains:

- Analytics: device-local usage journal and manga-specific insights. No separate owner passphrase is required.
- Library management: compact unlock and searchable table (25-record batches), local personal editing, cloud synopsis and protected publication metadata corrections.
- Protected source correction is limited to title, creators and publication status. It requires an authenticated owner session, a separate passphrase grant, a Hugging Face session with write-repos scope and a revision-pinned server-side update. The grant is encrypted in a Secure, HttpOnly, SameSite=Strict cookie and expires after 10 minutes.
- Media uploads, migrations and permanent media deletion remain with the Storage Controller.

## Cloudflare Pages Functions

| Route | Method | Responsibility |
|---|---|---|
| /api/auth/login | GET | Read-only Hugging Face OAuth start with state and PKCE |
| /api/auth/login-write | GET | Separate OAuth start requesting write-repos scope |
| /api/auth/callback | GET | Confidential code exchange, owner verification and encrypted session |
| /api/auth/session | GET | Session status only; never returns the bearer token |
| /api/auth/renew | POST | Renew eligible sealed session without widening scopes |
| /api/auth/logout | POST | Same-origin logout, provider revocation attempt and cookie clearing |
| /api/library | GET | Full private catalogue snapshot at an immutable dataset revision |
| /api/media/cover | GET | Authenticated, validated private cover bytes |
| /api/media/manifest | GET | Authenticated chapter manifest |
| /api/media/page | GET | Authenticated, revision-pinned private page bytes |
| /api/journal | GET, POST | Paginated active/removed Journal and create |
| /api/journal/[id] | PATCH, DELETE | Revision-checked edit, restore or soft delete |
| /api/journal/import/[action] | POST | Preview and commit reviewed additions |
| /api/journal/backup/[action] | GET, POST | Consistent export, recovery preview and restore |
| /api/synopsis/[id] | GET, PUT | Read, edit or reset personal synopsis |
| /api/master?action=status | GET | Owner-grant configuration/status |
| /api/master?action=unlock | POST | Verify separate owner passphrase and issue short-lived grant |
| /api/master?action=lock | POST | Revoke the owner grant |
| /api/master?action=update-metadata | POST | Revision-guarded title/creator/publication-status correction |

The server-side boundary lives in functions/_lib/mangaAuth.ts, personalStore.ts, journal.ts, requestLimits.ts and functions/api/. Access/refresh credentials are sealed; renewal checks exact owner and existing scopes. Redirects cannot forward credentials outside the provider origin. Explicit sign-out attempts provider revocation. Isolate-local rate limits are not distributed WAF protection. Do not put credentials in VITE_* variables, frontend code, URLs, localStorage or public build artifacts.

## Canonical private dataset layout

The private dataset uses a version-1 envelope in data/library.json:

- schemaVersion: 1
- mediaKind: manga
- entries: MangaEntry records

Canonical media paths:

- data/covers/<manga-id>.<original-extension>
- data/manifests/<chapter-id>.json
- data/manga/<manga-id>/<chapter-id>/<page-id>.<original-extension>

Catalogue cover descriptors include relative assetPath, MIME type, width, height, byte size and SHA-256. Creator roles and field-level metadata provenance are optional fields. Rights evidence and cover-rights records are managed separately by the Controller and must not be exposed as public reader metadata.

A read-only legacy catalogue fallback remains for older Controller layouts. If the canonical data tree contains files but data/library.json is missing, the reader fails with a recovery error rather than treating the dataset as empty.

## Source map

### Browser application

- src/App.tsx: application state, catalogue loading/refresh, routing, shelves, details and integration of reader/Master controls.
- src/domain/types.ts: MangaEntry, MangaChapter, MangaProgress, MangaPage, ChapterManifest and source-rights types.
- src/domain/validation.ts: runtime validation for untrusted catalogue, manifest, progress, IDs, MIME/path and metadata.
- src/domain/routes.ts: readable public slugs, immutable-ID resolution, legacy routes and History API contract.
- src/domain/filters.ts and advancedDiscovery.ts: local catalogue filtering and evidence-based discovery.
- src/domain/localReaderStorage.ts: reader progress/preferences.
- src/domain/personalShelves.ts, personalAnnotations.ts and personalCollections.ts: local personal organisation. collectionEditing.ts holds the collection edits used only by Master Controls.
- src/domain/localFullBackup.ts and related backup modules: manual validated export/import.
- src/domain/usageAnalytics.ts: device-local prospective usage journal.
- src/data/privateLibrary.ts and privateMedia.ts: browser clients for authenticated catalogue/manifests/pages.
- src/data/coverCache.ts and src/components/useMangaCoverArt.ts: verified private cover caching and lazy loading.
- src/data/offlineChapters.ts: explicit synthetic chapter offline downloads.
- src/components/VerticalReader.tsx: continuous chapter reader.
- src/components/MangaMasterControls.tsx and MangaAnalyticsPanel.tsx: lazy-loaded Master workspace and analytics.

### Server and delivery

- functions/_lib/mangaAuth.ts: OAuth session, encryption, owner checks and Hugging Face request helper.
- functions/api/auth/[action].ts: OAuth login/callback/session/renew/logout.
- functions/_lib/personalStore.ts and journal.ts: fixed-path HF JSON, revisions, import receipts and recovery.
- functions/api/journal/ and synopsis/: private personal API routes.
- src/domain/journal*.ts, src/data/journalGateway.ts, journalXlsx.ts and personalSynopsis.ts: validated client contracts.
- src/components/MangaJournal.tsx, JournalCsvImport.tsx, JournalBackup.tsx and MangaSynopsisCard.tsx: Journal, import, recovery and shared synopsis editor.
- functions/api/library.ts: canonical catalogue and read-only legacy fallback.
- functions/api/media/[kind].ts: cover, manifest and page delivery.
- functions/api/master.ts: owner grant and narrow source metadata corrections.
- public/sw.js: release-fingerprinted offline shell; private APIs are excluded.
- public/_headers: security headers and CSP.
- scripts/stamp-service-worker.mjs and scripts/live-cloudflare-smoke.mjs: release fingerprinting and live deployment verification.

### Build and test

- package.json / package-lock.json: Node >=22.12 package manifest and locked dependencies.
- vite.config.ts: Vite and Vitest.
- playwright.config.ts: Chromium E2E, optionally against production preview.
- playwright.cross-browser.config.ts: Firefox/WebKit smoke.
- e2e/: browser acceptance suites.
- .github/workflows/ci.yml: typecheck, Vitest, release tests, build, bundle budgets and Chromium.
- .github/workflows/cross-browser.yml: Firefox/WebKit reader/navigation parity.
- .github/workflows/live-cloudflare-smoke.yml: post-master deployment verification.

## Performance and reliability invariants

- One full catalogue read per load/refresh, not one metadata request per title.
- Cover requests are lazy, shared and cache-validated.
- Chapter preloading is bounded; decoded images are not unbounded.
- Stable page IDs are required to restore progress after manifest reordering.
- The service worker caches only verified app-shell releases and public artwork; it never caches private API responses.
- Two verified app-shell releases are retained for rollback; manga chapter CacheStorage is separate.
- scripts/check-bundle.mjs enforces measured JS/CSS budgets.

## Explicitly not implemented

- Automatic cross-device personal progress/annotation/collection sync.
- Private chapter offline downloads or encrypted private-media storage.
- In-app original-media upload, bulk media import, deletion or general dataset migration. Journal spreadsheet import is implemented.
- Shared cross-app SSO, runtime Shared Core imports or direct Novel Library data access.
- A verified physical iOS/Android acceptance record or real low-memory 300–1,000-page benchmark unless separately recorded.

See docs/DATA_CONTRACTS.md, docs/SECURITY.md, docs/DEPLOYMENT.md and docs/PROJECT_STATUS.md for related contracts and acceptance.

### Private-first entry
Hosted routes never render the synthetic catalogue. Startup restores an eligible session first; a confirmed missing session triggers one same-tab OAuth attempt, with a manual recovery link after callback errors or an unsuccessful attempt. Temporary errors show retry controls. Explicit sign-out stays signed out. Loopback fixture builds remain available for tests; no hosted URL parameter enables sample mode.

### Series details navigation
A committed details screen resets document scroll before paint, including after catalogue navigation, reader return, history traversal and direct reload after session restoration. Details history entries use manual browser scroll restoration; other entries retain native restoration. The reset is keyed to screen identity/readiness, never cover downloads or metadata updates. Chapter page and offset navigation remains owned by VerticalReader.

### Session expiry and sign-out across tabs
src/data/sessionFetch.ts handles catalogue, media, Journal (including import and backup) and synopsis requests. A 401 triggers one renewal shared by concurrent requests, then one replay. Writes are replayed because those handlers return 401 only from the session check, before reading the body or contacting the provider; provider 401s on writes become 428. Master Controls does not use this helper: its grant is tied to the access token, so renewal locks it. If renewal is refused, the reader, Journal and synopsis keep their state and show Sign in again; this uses a new tab when unsaved Journal or synopsis text would be lost.

Explicit sign-out posts one fixed word on a BroadcastChannel. Other open tabs clear private content and the cover cache, show the signed-out screen and do not start OAuth. Unsaved Journal, synopsis or comment text is shown read-only for copying until that page is closed; it is never stored or broadcast. A tab that misses the message loses access at its next request, because the shared cookie is gone, and may then make the usual single automatic sign-in attempt.
