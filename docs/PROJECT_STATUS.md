# Project status: Taiyou's Manga Library

**Snapshot date:** 6 December 2026  
**Repository:** [AdityaSreevatsaK/Taiyous-Manga-Library](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library)  
**Production:** [taiyous-manga-library.pages.dev](https://taiyous-manga-library.pages.dev/)  
**Default branch:** master  
**Verified implementation baseline:** `4139f718f48cc228147d7a200e2483fc029e40ac` (merged PR #83)

This is a dated evidence snapshot. Documentation-only commits may advance the SHA without changing the implementation. Recheck current source, PRs, checks and deployed assets before acting (AGENTS.md).

## Release and repository state

- Public source repository; no permission to publish private manga, credentials or personal records.
- All six checks passed for the implementation baseline, including Cloudflare Pages and live deployed smoke:
- [Quality, private HF acceptance and Chromium](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/47664061810)
- [Firefox/WebKit](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/47664061784)
- [Live Cloudflare smoke](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/47664061713)
- #73/#79 D1 foundation superseded by #80 private HF JSON; #81/#82 guided spreadsheet import and conflict comparison; #83 Master parity, automatic eligible session renewal and security hardening.
- #75 and #76 dependency updates merged; #77 TypeScript 7 update remains open and previously failed compatibility checks. No other open PR at inspection. Review exact current results before merging it.
- Branch protection, repository About settings and security alerts cannot be verified through the available connector. No account-level changes made.

## Implemented features and boundaries

| Area | State at verified baseline |
|---|---|
| Library shell | Editorial three-cover Home, six primary shelves, separate Journal, eight themes (Sepia, Paper, Charcoal, Midnight, Ocean, Plum, Night, Sage), Sun brand and cloud indicator |
| Routes/details | TML - Page name tabs, stable slugs/IDs, 25 chapters per page, spaced navigation, aligned ratings, no redundant saved-status text |
| Private catalogue | One validated, owner-authenticated immutable catalogue snapshot; local filtering; 90-second browse refresh with 60-second minimum, paused while reading |
| Private media | Authenticated pinned cover/manifest/page requests; ID-derived paths, MIME/size/SHA checks, lazy verified cover cache; fresh permission before cached server cover delivery |
| Reader | Continuous vertical whole chapter; preloads bytes at concurrency 3, retains nearby three-page source window and refetches evicted pages; physical hardware metrics unverified |
| Archive personal data | Device-local progress, shelves, ratings, notes, tags, favourites, chapter completion, collections and prospective opt-out analytics; validated local v2 backup |
| Journal | Independent owner-only CRUD, stable revisions/tombstones, reading status separate from publication, optional archive linkage and local preference comparison |
| Spreadsheet import | Guided XLSX/CSV; recognised legacy mapping, all visible worksheets, blank reading status = Plan to Read, solid yellow title = favourite, grouped duplicates and explicit review; additions only, idempotent batches |
| Cloud persistence | Fixed-path private HF JSON Journal and synopsis; parent-guarded commits, exact immutable read-back, consistent Journal backup and non-overwriting recovery; no D1 required |
| Synopsis | Shared Details/Master editor; preserve existing local overrides until explicitly reviewed; reload only for recovery; demo stays local |
| Master | Compact unlock, searchable table and 25-record batches; independent passphrase, 10-minute grant and explicit write scope for narrow source metadata corrections |
| OAuth | Dedicated owner OAuth with state/PKCE, sealed HttpOnly cookies; eligible renewal without broader scope; explicit sign-out attempts provider revocation and clears Master grant |
| Security | No-store private API, explicit credential redirect controls, bounded bodies, CORP, hashed offline CSP, per-isolate authentication limits, anonymous/forged/wrong-owner regression tests |
| Offline | Synthetic explicit sample downloads and two verified app-shell releases; private chapter pages online-only; cached covers not encrypted |

## Ownership and configuration

- Private dataset: AdityaSreevatsaK/Taiyous-Manga. Storage Controller owns original-media ingestion, backup, migration and deletion. This app owns narrow authorised metadata corrections and private personal JSON APIs, not general dataset operations.
- Production: Cloudflare Pages, Node 22 build, React 18/TypeScript 5.9/Vite. Dedicated OAuth callback /api/auth/callback; existing runtime settings in DEPLOYMENT.md. No new database, binding or migration for a fresh HF setup.
- Novel Library is a visual and architectural pattern reference, not a runtime dependency or shared SSO. Never reuse its credentials or cookies.

## Remaining acceptance and operational risks

1. Record genuine production owner login, renewal, revocation and two-device Journal/synopsis write/read-back. Actual owner spreadsheet import has not been verified by these development sessions; do not import real records without explicit authority.
2. Verify owner-protected source metadata edits using approved disposable data; confirm immutable lineage and backup read-back.
3. Verify Cloudflare distributed rate limits/WAF, HF/GitHub MFA, secret/dependency alerts, branch protection and independent private backups with owner/account access. Isolate-local rate limiting is not distributed protection; stateless cookie replay remains possible until expiry/revocation.
4. Complete physical iOS/Android and low-memory 300–1,000-page benchmarks.
5. Other archive-local state does not sync; no private chapter offline downloads, general original-media upload/deletion or automatic metadata enrichment. No automatic overwrite of existing Journal entries.

See MANGA_READING_JOURNAL.md for import/storage contract; SECURITY.md for controls and limitations; TESTING.md for exact evidence and REAL_DEVICE_ACCEPTANCE.md for hardware results. Dated audit reports and PROJECT_HISTORY.md remain historical.

## UI refinement release candidate

The compact eight-theme selector and public Hub footer are implemented in this change; release acceptance remains conditional on the exact PR head and post-merge production checks. Existing theme identifiers, preferences, authentication and private data contracts are unchanged. Cloudflare Git integration remains the publishing mechanism.

## Cover download concurrency refinement

The browser now limits uncached cover transfers to four simultaneous requests per tab, matching Novel Library. Cache hits and the single bulk catalogue path are unaffected; no API or dataset change. Release acceptance requires the full existing CI and live production smoke.

## Private-first entry refinement

Hosted Manga Library removes sample catalogue navigation and automatically starts ordinary Hugging Face OAuth after confirmed session absence, following Anime Library. Existing sessions renew silently, explicit logout stays signed out, and recovery states never show dummy data. Synthetic fixtures remain available only on loopback for existing tests. Full CI and production verification remain release gates.
