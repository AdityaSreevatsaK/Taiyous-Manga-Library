# Project status: Taiyou's Manga Library

**Snapshot:** 2 January 2027 for master, release evidence and the locked stack. Other entries keep the dates they give.  
**Latest observed master:** [`9d2bc2e41016e7c029767fbf9264fc3a446c7c4e`](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/commit/9d2bc2e41016e7c029767fbf9264fc3a446c7c4e), merged PR #108, 2 January 2027 (UTC).  
**Application implementation baseline:** the same commit. It replaces `a09f5cf` (PR #102); #97 and #103 to #107 changed no application source.  
**Production:** https://taiyous-manga-library.pages.dev/ | **Default branch:** master.

This is a dated observation, not a release authority. Recheck current source, open PRs, CI, deployment and manual acceptance before work. Implemented means code exists; verified requires named tests; deployed requires matching live evidence; owner acceptance is separate.

## Release evidence

All six checks on #95 (`6d84267`), the application baseline at the 21 December snapshot, succeeded. The source comparison from #95 to #98 contains only documentation, workflows and Playwright reporting configuration; application runtime code and dependency lockfile are unchanged. Issues #69 and #70 remain open.
- [Quality, synthetic HF acceptance and Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50284182138): 216 unit tests in 42 files; 134 Chromium tests; offline release tests and bundle budgets passed.
- [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50284182318): 23 tests passed.
- [Live Cloudflare smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50284182171): passed; Cloudflare Pages check also succeeded.

Subsequent release evidence:
- [#96 documentation reconciliation](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/96): merged, [quality/Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50612027895), [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50612027947) and [live smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50612027901) passed.
- [#98 Actions housekeeping](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/98): four PR checks passed; merged at `d34bf811f69dc15ad507c53e508426c84332c68e`. All six master checks passed: [quality/persistence/Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50868110475), [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50868110481), [live smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/50868110541) and Cloudflare Pages deployment.
- [#102 collection manager in Master Controls](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/102), the application baseline until #108: [quality/persistence/Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51146010739) (228 unit tests in 45 files; 139 Chromium tests), [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51146010863) (23 passed, 1 skipped) and [live smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51146010987) passed on master.
- [#97 development dependencies](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/97): merged 23 December 2026 at `7f720b35f1a50da73bbe3da8886875063e8dd39b`. [Quality/persistence/Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51252930591), [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51252930533), [live smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51252930561) and [CodeQL](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51252929777) passed on master. Owner-signed-in behaviour and physical devices were not checked.
- [#106 Vite 8.4.6](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/106), merged at `6cc3b2e`, and [#107 plugin-react 6.4.0](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/107), merged at `f1492b8`, both 30 December 2026 (UTC). On `f1492b8`, [quality/persistence/Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/52817016583), [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/52817016433) and [live smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/52817016504) passed.
- [#108 reading progress, backups and reader reliability](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/108), the current application baseline: merged 2 January 2027 at `9d2bc2e`. On master, [quality/persistence/Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/53280755432) (232 unit tests in 45 files; 146 Chromium tests), [live smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/53280755413) and [CodeQL](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/53280756080) passed. **Firefox/WebKit tests did not run on `9d2bc2e`:** [the master run](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/53280755408) was cancelled at its 20-minute limit while the browsers were still installing. They passed on the PR head `10e568d` in [the PR run](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/53280447908) (23 passed, 1 skipped).

Bundle sizes on master `9d2bc2e` ([CI](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/53280755432), 2 January 2027), with the collection manager in the lazy Master chunk, against the current limits: Core JS 329.4/335 KiB, CSS 149.8/151.6 KiB (gzip 26.3/26.8); lazy Master JS 33.1/40 KiB (gzip 9.4/11), CSS 14.1/14.4 KiB (gzip 2.6/2.7); lazy Journal JS 50.7/52.5 KiB (gzip 16.8/18), CSS 2.6/2.8 KiB (gzip 0.9/1). Core is what the home route loads. On 23 December 2026 the owner approved raising the combined Core and Master JS limit from 365 to 375 KiB, because under 0.2 KiB was then spare in each group. See [bundle budgets](TESTING.md#bundle-budgets).

Locked stack: React/React DOM 18.3.1, TypeScript 7.1.2, Vite 8.4.6, plugin-react 6.4.0, Vitest 5.1.2, Playwright 1.66.1; Node >=22.12, CI Node 22. Cloudflare Pages Git integration publishes master; Actions validates, not publishes. No D1 required.

## Current capabilities

| Area | State and boundary |
|---|---|
| Catalogue and shell | Deployed; six primary shelves, independent Journal/Master, three contained hero covers, local search/advanced filters, tags, collections; one full immutable catalogue request per load/refresh, 90s browse check and 60s minimum; no per-title metadata N+1 |
| Shared chrome | Deployed #88–89, #94–95: eight persisted themes, compact explicit picker, CSS-only native glowing scroll spine, transparent light/dark SVG tab favicons, Hub footer outside reader, labelled Advanced search above 1100px and compact icon otherwise |
| Entry/authentication | Deployed #87/#92: themed opening screen, silent eligible renewal, one automatic HF login attempt after confirmed missing session; callback errors/offline show recovery; explicit logout stays signed out. Hosted sample catalogue/switch removed; loopback fixtures retained |
| Details | Deployed #93: new details screens and reload start at top; manual details history restoration; other routes retain native restoration; 25 chapters per page, stable links, TML titles |
| Cover delivery | Deployed #90: lazy, verified and deduplicated; bounded IndexedDB/hot cache; four concurrent cold downloads per tab; stale queued work discarded after logout |
| Reader | Deployed; whole-chapter continuous vertical flow; chapter-only Previous/Next; immutable page identity and offset; verifies all chapter bytes at concurrency 3, retains nearby page sources (three pages for normal portrait chapters, or up to 12 when short pages need more to fill the viewport), refetches distant evictions. Physical memory not established |
| Archive personal data | Implemented/automated verified: device-local progress, preferences, ratings, notes, tags, favourites, completion, shelves, nested collections and prospective opt-out usage analytics; v2 local backup |
| Journal and synopsis | Implemented/deployed; owner-only fixed-path private HF JSON, revision guards and immutable read-back; independent reading history, guided multi-sheet XLSX/CSV, grouped duplicate review, idempotent additions, non-overwriting backup/recovery; real owner cross-device writes unverified |
| Master | Implemented/deployed; passphrase-free device analytics; separate protected title/creator/publication-status correction, write scope, 10-minute grant and revision guard. Actual owner correction unverified |
| Security | Automated verified; owner OAuth/state/PKCE, sealed cookies, no-store gateway, redirect/size/MIME/SHA checks, fresh permission before server cached-cover delivery, hashed offline CSP, isolate-local limits. Not a penetration test |
| Offline | Verified two-release public app-shell rollback; local synthetic chapter download tests. Hosted private chapter reading remains online-only; cached covers are not encrypted or a private offline reader |
| CI operations | Merged and verified #98; duplicate HTML reports removed, raw failure diagnostics retained seven days, routine uploads avoided (one-day policy if necessary), automatic npm caching and checkout credential persistence disabled. See OPERATIONS.md for the measured 1,035-run inventory and deletion/cache-access blockers; zero bytes reclaimed at that checkpoint |
| Superseded | Historical GitHub Pages preview, D1 Journal foundation (#80), hosted demo fallback (#92), always-visible theme swatches (#89), square PNG browser favicon (#94). Keep migration evidence; installed PWA icons unchanged |

Session recovery, sign-out across tabs, retained Journal/synopsis drafts, and refetching chapter manifests after a library revision change ([#100](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/100), merged at `1339b5f`):
- **Synthetic tests:** passed on master for [#100](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51133993035) and [`7f720b3`](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51252930591). Browser coverage is Chromium only. Keeping a synopsis draft when the session ends has only a unit test of the shared draft register, not a browser test.
- **Deployed:** live smoke matched production's main assets and service-worker fingerprint to the master build for [#100](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51133993381) and [`7f720b3`](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51252930561). It runs anonymously and does not exercise these features.
- **Not verified:** a real owner session or a physical device (#69 and #70).

See [architecture](ARCHITECTURE.md#session-expiry-and-sign-out-across-tabs).

Reader progress and reliability fixes ([#108](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/pull/108); deployed 2 January 2027 and covered by synthetic tests, not yet checked with a real owner session or a physical device):
- **Progress and backup:** private progress is backed up and saved without first loading the saved chapter. An unusable record can be set aside without losing it. Reopening and reloading keep the position in tall pages.
- **Reader:** short connection drops and library changes no longer need a retry for each page, and short pages fill the screen.
- **App:** leaving a loading chapter is respected, unsaved comments survive navigation within the tab, and a missing Journal or Master script no longer blanks the app.

Details: [local persistence](LOCAL_PERSISTENCE.md) and [architecture](ARCHITECTURE.md#3-chapter-manifests-and-pages).

## Boundaries and priorities

- Storage Controller owns original-media ingestion, canonical manifests, backups, migrations and deletion. Retriever owns authorised acquisition/package handoff. Library owns read gateway, UI and narrow authorised metadata/personal writes, not general dataset operations. Novel/Anime are pattern references, not runtime dependencies; Hub is navigation only.
- P0 [#69](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/issues/69): record owner production OAuth, private catalogue/cover/manifest/page access, renewal/logout, cache clearing and secret isolation. Journal/synopsis cross-device persistence and protected corrections need authorised disposable records; no real imports or writes authorised by this snapshot.
- P1 [#70](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/issues/70): physical Android/iOS 300/500/1000-page memory, network, rotation and resume evidence using synthetic authorised assets. Automated source-window bounds do not prove peak hardware memory.
- Account-only controls (MFA, distributed WAF/rate limits, GitHub branch protection/alerts, independent backups and Cloudflare dashboard configuration) are not independently verified. No changes to them.
- Planned/not implemented: automatic sync of other archive-local fields, private chapter offline downloads, general media upload/deletion/migration, automatic enrichment or shared SSO. Keep strict no unnecessary paid infrastructure.

For details use [architecture](ARCHITECTURE.md), [history](PROJECT_HISTORY.md), [roadmap](ROADMAP.md), [testing](TESTING.md), [deployment](DEPLOYMENT.md), [security](SECURITY.md) and [manual acceptance](REAL_DEVICE_ACCEPTANCE.md). Historical audits remain dated provenance, not current instructions.
