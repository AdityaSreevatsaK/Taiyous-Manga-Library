# Real-device and production acceptance checklist

**Status:** Manual acceptance remains unverified unless a dated result is recorded below. This file is a procedure, not evidence of a pass.

## Record each session

| Field | Value |
|---|---|
| Date / tester | |
| Device and memory | |
| OS and version | |
| Browser and version | |
| Tested master commit SHA | |
| Cloudflare deployment / live-smoke run | |
| Network state | |
| Steps, result and evidence | |

Use the original synthetic Five Chapter Scroll Trial in a loopback development/test build, or authorised disposable data in a separate approved environment. Hosted production has no sample navigation; do not enable it for acceptance. Never upload private licensed manga to public CI or screenshots.

## Production shell and deployment

- [ ] Confirm current master SHA and Cloudflare deployment match.
- [ ] Check /, /library, /offline, /master, manga details and direct chapter/page routes.
- [ ] Verify service-worker fingerprint and cold offline app-shell launch.
- [ ] Check the six visible primary shelves: Home, Currently Reading, Trying Out, Available Offline, Finished and All Manga.
- [ ] Check Master Controls and Analytics routes, including /master?view=analytics, and the independent /journal route.
- [ ] Verify TML tab titles, 25 chapter rows, spaced controls, grouped import review and responsive Master table.
- [ ] Confirm theme-specific Sun mark and transparent browser-tab favicon across all eight themes; installed PWA icons are unchanged.
- [ ] Confirm compact theme disclosure, responsive Advanced search, Hub footer outside the reader and new details routes opening at the top.
- [ ] In a signed-out browser, confirm automatic one-shot HF sign-in; verify callback failure/offline recovery and explicit logout without a dummy catalogue.
- [ ] Confirm public shell contains only synthetic demo data and no private manga assets or credentials.

## Reader and UI

- [ ] Test 320–430px portrait, landscape, split-screen, tablet and desktop layouts.
- [ ] Check the cloud status control immediately after the wordmark, real connection state and keyboard access.
- [ ] Check three-cover Home hero: all three covers visible and contained, centre selected initially, hover/focus updates title/creator/synopsis/actions.
- [ ] Test whole-chapter vertical scrolling without per-page Next/Previous controls.
- [ ] Confirm Previous/Next navigate chapters only and chapter-boundary controls disable correctly.
- [ ] Verify direct links, page selection, Back/Forward and reload.
- [ ] Resume saved progress at the correct immutable page ID and approximate tall-page offset.
- [ ] Test focus, keyboard, touch, rotation, app background/resume and reduced motion.
- [ ] Verify no horizontal overflow, clipped controls, unreadable contrast or distorted covers.

## Local personal data

- [ ] Change theme, personal shelf, rating, notes, tags and favourites. Chapter-completion markers have no control in the app at present.
- [ ] Create nested collections, add/remove membership and test confirmation/revision conflicts.
- [ ] Export the personal JSON backup and restore into a disposable browser profile.
- [ ] Confirm invalid/stale local records are preserved and unrelated records remain unchanged.
- [ ] Check usage analytics opt-out, per-manga reading time, action history, JSON export and typed-confirmation clearing.
- [ ] Confirm clearing analytics does not clear reading progress or annotations.
- [ ] In the local synthetic fixture environment only, download a synthetic chapter, cold-start offline and verify checksum-backed reading.
- [ ] Remove the synthetic offline copy and confirm progress and other copies remain.

## Owner-authenticated private dataset checks

These checks require the actual owner account and must not be inferred from anonymous CI.

- [ ] Sign in through the dedicated Manga Hugging Face OAuth flow.
- [ ] Confirm the complete private catalogue loads and local tag/shelf/search filtering does not generate per-title metadata calls.
- [ ] Confirm a known private cover loads through /api/media/cover and the network panel shows no HF bearer token or private HF URL.
- [ ] Open a known private chapter, load its manifest and pages, and verify chapter navigation and saved position.
- [ ] Verify eligible automatic session renewal without a new scope; legacy sessions may need one sign-in.
- [ ] Sign out and confirm private API reads are denied, the local private cover cache and Master grant are cleared, and provider revocation result is accurately reported.
- [ ] Verify the separate write OAuth scope and configured Master passphrase without exposing their values.
- [ ] Test one title/creator/publicationStatus correction against a disposable dataset or explicitly approved test record; confirm revision conflict behaviour and immutable IDs/slugs.

## Cloud personal-data acceptance

- [ ] With a disposable or explicitly authorised record, save a Journal entry on one device and read it on another; verify stale revision rejection, non-overwriting import and backup recovery.
- [ ] Edit a personal synopsis, verify read-back on a second device, then test reset and explicit migration of a legacy local override. Confirm the source synopsis and other personal fields are unchanged.
- [ ] Do not import the actual private workbook or mutate production records without explicit approval.

## Automated synthetic release regression

The repository also runs `e2e/manga-private-long-chapters.spec.ts` against the production build in desktop Chromium with a 390px viewport, fake same-origin owner/session responses and locally generated page bytes. It exercises 300, 500 and 1,000-page manifest/reader flows, verifies full-chapter fetch completion, bounded live blob URLs, page jumps and mobile horizontal overflow. `src/data/chapterPreloader.test.ts` separately checks 300/500/1,000-page loading and release. These are synthetic checks only. They do **not** demonstrate production Hugging Face OAuth, real private images, or physical-device memory performance.

## Long chapter acceptance

Use owned/generated disposable images representing intended page sizes at 300, 500 and 1,000 pages. Record initial render, total downloaded bytes, retained page-source count/memory, scroll responsiveness, peak memory where available, decoded image count, failures, rotation/restart and recovery after cache eviction. Deterministic unit geometry tests are not a hardware memory benchmark.

## Current result log

No physical-device or owner-authenticated pass is asserted by this checklist. Add dated evidence only after the test is actually performed. If unavailable, record **Not tested**.
