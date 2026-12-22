# Testing and release verification

## Current automated quality gates

### Main workflow: Verify Manga Library

.github/workflows/ci.yml runs on master pushes, pull requests and manual dispatch. It uses Node 22 and npm ci.

Quality job:
1. npm run typecheck
2. npm test (Vitest)
3. service-worker fingerprint tests
4. two-release offline transition tests
5. npm run build
6. scripts/check-bundle.mjs
7. bundle asset reporting

Browser job runs after quality:
- Installs pinned headless Chromium.
- Builds the production app.
- Runs E2E_PRODUCTION=1 npm run test:e2e against Vite preview.
- Retains one copy of raw Playwright failure results (traces/screenshots/error context) for seven days; list reporter logs provide test summaries. No duplicate HTML report or routine success upload.

### Private HF persistence job

Runs actual Journal/synopsis handlers against a synthetic HF provider, testing permissions, parent revisions, explicit missing-file bootstrap, interrupted commits, import receipts and backup recovery. No production credentials or records.

### Cross-browser workflow

.github/workflows/cross-browser.yml builds the production app and runs e2e/cross-browser.spec.ts in Firefox and WebKit. This is a focused reader/navigation smoke suite, not a full parity suite in every browser. On PRs it is path-filtered to source, public, E2E, package and workflow/config changes; docs-only changes may not trigger it. Master pushes run it. Do not report an untriggered check as passed.

### Live Cloudflare smoke

.github/workflows/live-cloudflare-smoke.yml builds the current master commit and checks:
- Public homepage and React shell.
- Expected built asset names are served.
- SPA deep links, including manga/chapter routes.
- Deployed service-worker release fingerprint.
- Required public security headers.
- Anonymous private reads and mutations, including Journal, synopsis, Master and renewal, return private no-store JSON denial.
- OAuth login redirects to Hugging Face through a secure redirect.
- Built assets are non-empty.

This workflow verifies the public deployment and anonymous security boundary. It does not sign in as the owner or read private manga.

## Verified baseline and release evidence

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the single dated baseline, test counts, bundle measurements and exact run links. Automated synthetic and anonymous live checks do not establish real owner or physical-device acceptance.

## Important test suites

- src/domain: IDs, validation, routing, filters, reader ordering, progress, personal records, backup import/export, collections, advanced discovery, analytics and chart date calculations.
- src/data: private catalogue, cover cache, private media gateway, offline chapters and chapter preloader.
- functions/_lib/securityBoundary.test.ts: anonymous, forged and wrong-owner denial, redirects, bounded requests, sign-out, revocation, rate limits and cached cover permission checks.
- functions/_lib/personalStore.test.ts: synthetic private HF JSON integration.
- e2e/manga-journal*.spec.ts and manga-cloud-synopsis.spec.ts: guided import, comparisons, backups, titles, cloud editor and pagination.
- functions/api/master.test.ts: protected metadata patch validation, immutable lineage, revisions and owner correction logic.
- src/data/privateLibrary.test.ts: catalogue response and private-library client behaviour.
- src/domain/mangaCloudGateway.test.ts: Cloudflare OAuth, owner verification, catalogue reads, legacy fallback and anonymous denial.
- src/domain/mangaPrivateMediaGateway.test.ts: owner-only cover/manifest/page delivery, revision checks, MIME/size/SHA validation and no-store responses.
- src/domain/privateMediaContracts.test.ts: legacy no-network stub and domain-level private media identity validators.
- e2e/manga-reader.spec.ts: reader journeys, progress, chapter controls, synthetic offline and responsive interactions.
- e2e/manga-master-parity.spec.ts: Master Controls, analytics metrics/events, owner edit gates and responsive dashboard parity.
- e2e/cross-browser.spec.ts: focused Firefox/WebKit route and reader checks.
- scripts/stamp-service-worker.test.mjs and scripts/sw-release-transitions.test.mjs: release fingerprint and two-version shell rollback.

Read the actual current test source before relying on the list; tests evolve with the implementation.

## Required acceptance for changes

- Domain changes: positive, invalid, boundary, duplicate-ID and legacy-data tests.
- API/security changes: anonymous, wrong-owner, expired session, invalid ID/path, wrong revision, invalid MIME/size/hash, upstream error and concurrency cases where relevant.
- Reader changes: exact page identity/resume, whole-chapter vertical scroll, chapter-only navigation, failed image handling and bounded image loading.
- Personal data changes: corruption preservation, stale writes, backup compatibility, explicit destructive confirmation and no unrelated record deletion.
- UI changes: accessible labels/focus, no horizontal overflow, 320/390/768/1280 px minimum and relevant split-screen/mobile widths.
- Service worker changes: complete staging, offline cold start, old verified shell retention and no deletion of chapter/user caches.
- Private integration changes: synthetic tests plus a disposable authorised dataset. Never expose live private media or credentials in public CI.

## Manual acceptance that automation cannot replace

- Owner sign-in and actual private cover/manifest/page rendering.
- Production Cloudflare secret and OAuth write-scope configuration, eligible renewal, provider logout revocation, two-device Journal/synopsis persistence and recovery.
- Real protected metadata correction and revision-conflict recovery on a disposable private dataset.
- Physical Android Chrome and iOS Safari behaviour.
- Low-memory 300–1,000-page image decode/scroll performance.
- Real browser storage eviction and restoration.

Record device, OS/browser, tested commit SHA, Cloudflare smoke URL, steps and result in docs/REAL_DEVICE_ACCEPTANCE.md. If not performed, say "Not tested". Firefox/WebKit automation is not proof of iOS Safari hardware behaviour.

## Test commands

    npm ci
    npm run typecheck
    npm test
    npm run build
    node scripts/check-bundle.mjs
    E2E_PRODUCTION=1 npm run test:e2e
    npx playwright test --config playwright.cross-browser.config.ts

Never remove a failing test or widen a bundle budget just to make CI green. Any budget change needs measured before/after output and a documented reason.

`e2e/scroll-spine.spec.ts` runs in Chromium plus the focused Firefox/WebKit workflow. It checks eight theme tokens on root/nested navigation, persistence, native reader scrolling and picker styling, Chromium gradient/glow/width, Firefox standard colours and forced-colour fallback where supported. Real Safari/iOS visual hover, drag and touch acceptance remains separate from Playwright WebKit.

### Bundle budgets

scripts/check-bundle.mjs gives the lazy Journal and Master Controls routes their own budgets. Everything else, including any new or renamed chunk, counts as Core, which is what the home route loads. A group with no matching files fails the check.

Until 22 December 2026 Core also included the lazy Master chunk. Its limits were divided, not raised: Core plus Master still totalled 365 KiB JS, 166 KiB CSS and 29.5 KiB CSS gzip. Sizes are from the [master CI run](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51133993035) for `1339b5f`:

| Budget | Before the split: measured / limit | Core after it: measured / limit | Master after it: measured / limit |
|---|---|---|---|
| JS | 364.5 / 365 KiB | 334.6 / 335 KiB | 29.9 / 30 KiB |
| JS gzip | no limit | no limit | 8.3 / 8.4 KiB |
| CSS | 163.7 / 166 KiB | 149.6 / 151.6 KiB | 14.1 / 14.4 KiB |
| CSS gzip | 28.9 / 29.5 KiB | 26.3 / 26.8 KiB | 2.6 / 2.7 KiB |

The collection manager, with the collection-editing helpers only it uses, then moved from Core to Master, because it renders only in Master Controls. Sizes are from the [PR #102 CI run](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51143601855), whose bundle check failed as expected because it still had the old Master limits:

| Budget | Core before | Core after the move: measured / limit | Master before | Master after the move: measured / limit |
|---|---|---|---|---|
| JS | 334.6 / 335 KiB | 330.0 / 330.15 KiB | 29.9 / 30 KiB | 34.7 / 34.85 KiB |
| JS gzip | no limit | no limit | 8.3 / 8.4 KiB | 9.5 / 9.7 KiB |

CSS did not move: both stylesheets kept their content hashes, so their limits are unchanged. The home route loads 4.6 KiB less JS, but combined JS was 364.6 of 365 KiB, leaving under 0.2 KiB spare in each group, so almost any change would have failed the check.

On 23 December 2026 the owner therefore approved raising the combined Core and Master JS limit from 365 to 375 KiB. No application code changed. Measured sizes are from the [master CI run](https://github.com/AdityaSreevatsaK/Taiyous-Manga-Library/actions/runs/51146010739) for `a09f5cf`:

| Budget | Measured | Previous limit | Current limit |
|---|---|---|---|
| Core JS | 330.0 KiB | 330.15 KiB | 335 KiB |
| Master JS | 34.7 KiB | 34.85 KiB | 40 KiB |
| Master JS gzip | 9.5 KiB | 9.7 KiB | 11 KiB |

The Core limit is the home-route limit from before the move. The Master gzip limit keeps the measured compression ratio at the new raw limit (9.5 / 34.7 × 40 ≈ 11 KiB), so gzip does not block the raw allowance.

Core and Master CSS limits are unchanged, as are the Journal limits: JS 52.5 KiB (18 KiB gzip) and CSS 2.8 KiB (1 KiB gzip). When code moves between Core and Master, move the allowance with it and keep the combined limit; raising that limit again needs owner approval. Reassess against measured assets, not by bypassing checks.

Headless Firefox may report `scrollbar-width: none` for native controls; compare the application against an independent native-width probe in the same engine, and assert the authored standard/forced-colour declarations separately. The hover/drag test verifies source declarations independently of minifier/CSSOM serialisation; the gradient and either exact authored inset-glow strength are also checked on the rendered Chromium app, because native pseudo-state is browser-controlled. Both resting and interaction strengths are independently mandatory in the stylesheet. Actual native hover/drag paint and physical-device appearance remain manual acceptance items.

Vite 8 production CSS may shorten equivalent hex colours (`#000000` to `#000`). Scroll-spine regression checks canonicalise short hex and assert the exact expected track and thumb per theme. Notification positioning is measured after its existing entrance animation settles, retaining the original minimum position assertion. No UI behaviour or test coverage is removed.

The compact theme disclosure is shared by catalogue and details headers. Browser coverage opens the palette explicitly, checks all eight existing colours, verifies selection and persistence, checks dismissal/focus restoration and responsive geometry. The Hub footer is a plain referrer-suppressed external link on non-reader pages; verify its clickability at narrow widths without navigating away during CI. Cloudflare Git integration remains the sole publishing path; the live smoke workflow verifies the deployed master build.

Cover concurrency regression: synthetic unit tests exercise four active slots, duplicate requests, cache hits during saturation, failure recovery and sign-out with queued work. The existing twenty-cover browser acceptance additionally checks the four-request ceiling and one bulk catalogue request per load, then no cover redownload on refresh. The limit is per tab, not a server-wide throttle.

Private-first entry coverage in manga-bootstrap.spec.ts uses the loopback private-mode switch to test one-shot automatic OAuth, callback error recovery, temporary failure handling, authenticated startup and explicit logout without demo fallback. Host-policy unit tests ensure a hosted URL cannot enable fixtures. Existing synthetic suites remain loopback-only. The live OAuth gateway and owner session still require separate acceptance.

Details scroll regression: cross-browser.spec.ts exercises a deeply scrolled synthetic authenticated catalogue, details entry, reload, Back/Forward and return from a scrolled reader. Assert document scrollY is zero after details render and native catalogue restoration remains enabled. Existing chapter position/resume tests remain unchanged.

WebKit's failed private scroll reload trace showed the service-worker-controlled request bypassing the Playwright page route and receiving the local preview HTML fallback rather than synthetic JSON. Scope service-worker blocking and context-level API interception to the private scroll test, and explicitly assert a new catalogue mock hit on reload. Scroll, history and reader-return assertions remain intact; dedicated offline suites still use real service workers.

Browser-tab branding uses the Novel Library's approved transparent SVG sun variants. The browser suite checks the SVG MIME type, all eight theme mappings, persisted theme on reload, no rectangular background, and both variants in the verified offline shell. Existing installed-app PNG icons are unchanged. The shell-release failure test targets the active transparent favicon.

Advanced search masthead parity follows Novel Library's labelled desktop control and icon-only layout at widths up to 1100px, with existing Manga theme tokens. Browser regression checks label visibility, spacing, typography, contrast across eight themes, header geometry, and keyboard activation without changing filters or routes.

Advanced-search computed-style assertions account for CSS flex-item blockification: an inline-flex child of the flex masthead computes to flex. Keep the original layout, contrast, spacing, typography and interaction checks.

CI package-manager caching is explicitly disabled, checkout credentials are not persisted, and existing per-PR/ref cancellation is retained. See [Actions housekeeping](OPERATIONS.md#actions-storage-and-housekeeping) for measured inventory and deletion limitations. To inspect an extracted trace locally, use `npx playwright show-trace path/to/trace.zip`. No changes to test scope, retry policy, assertion semantics or deployment verification.

Session recovery coverage: sessionFetch.test.ts checks shared renewal, single replay and refused or unavailable renewal; personalStore.test.ts checks that a write's 401 always precedes provider access; manga-session-recovery.spec.ts covers sign-out across tabs, kept Journal drafts, reader expiry and reopening a chapter after a revision change. All use synthetic responses. Real token expiry, OAuth in a second tab and physical-device behaviour still need owner acceptance.
