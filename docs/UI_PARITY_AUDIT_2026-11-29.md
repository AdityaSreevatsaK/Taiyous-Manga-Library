# Novel and Manga Library visual parity: 29 November 2026

**Target:** Taiyou's Manga Library, feature branch `feat/novel-ui-parity-20261129` (based on `master` at `2e210f17014a5e305b4da8a574d329ee851c7491`).

**Visual reference:** Taiyou's Novel Library `master` at `4d2f7e9dc38e479ffcfe9c420e16d6a6f0931320`. The owner's seven annotated screenshots are visual acceptance references. The Novel application is **not** a runtime dependency.

## Implementation and intended behaviour

| Surface | Observed inconsistency | Feature branch response |
| --- | --- | --- |
| Shared masthead | Manga's cloud icon status dot visually obscures the cloud | Replace the incorrect open SVG paths with the exact closed Lucide Cloud glyph from Novel's pinned 0.577.0 version. Restore the reference 6px dot at 51%/56%, preserving connection state and keyboard access. |
| Home introduction | Manga sparkle motif resembles broken ornamentation | Use recognisable decorative four-point sparkles, sized to match the heading |
| Home Literary Journal | `COLLECTION NOTES & INDEX` and masthead centre lines do not align; also present in Novel | Use balanced three-column CSS grids for both lines in Manga; track an isolated equivalent Novel Library fix |
| Details hero | Extra Back to the shelf link and redundant `THE STORY / PRIVATE LIBRARY` label | Remove back link; use restrained `MANGA DETAILS` eyebrow inside a shaded title/author block |
| Details artwork | Manga's hero takes less usable space than the Novel hero | Restore full-width background image, edge-to-edge crop and larger artwork placement; keep missing-cover fallback and image privacy |
| Details rating | Extra visible fieldset box | Remove the outer rating border and background without disturbing rating submission or mobile selector |
| Reading progress | Unequal widths and visual hierarchy between start/resume and finished controls | Uniform full-width, aligned controls with differentiated primary/secondary treatment |
| Personal notes | Inconsistent label and form typography | Match the established sans-serif personal annotation pattern |
| Manage this manga | Non-actionable storage explanation | Add direct navigation to protected Master Controls; preserve local reading shelf/tag options and the explicit offline limitation |
| Chapter list | Redundant `Manage completed chapters` accordion | Remove its UI; leave already saved completion records untouched and retain the continuous chapter reader |
| All Manga | Low-contrast metadata, thin labels, cramped filters, uneven title sizing | Apply semantic editorial theme tokens and responsive filter/title alignment across six themes |
| All Manga cards | Unnecessary `Explore series` text when entire cover/title already navigate | Omit the extra visual prompt; preserve cover and title links and actual rating information |
| Collections | `Manage my collections` on All Manga instead of Master | Relocate the same local collection manager to Master > Library management; retain collection filters, membership picker and backup semantics |

## Scope decisions

- Manga chapter reading remains **continuous image scrolling**, whereas Novel chapters remain **EPUB text**. Sharing the shell must not blur these domain-specific controls.
- Private catalogue data, Hugging Face access, Master authorisation, storage contracts, progress identifiers, publication state and browser-local personal records have not been migrated.
- No imported rights-protected media, personal ratings, stored notes or private user records were added to public Git.
- Manga Reading Journal draft PR #73 edits both `src/App.tsx` and `src/novel-parity.css`; reconcile its overlap before either PR merges.
- The Novel Library's Literary Journal centring issue requires a **separate Novel repository branch/PR**. Do not copy Novel source into this app or merge independent applications together.

## Acceptance

- `npm run typecheck`, `npm test`, `npm run build`, Playwright Chromium and Firefox/WebKit smoke as configured in CI.
- New `e2e/manga-ui-parity.spec.ts` checks the Journal's shared centre axis, cloud-status dot, Master collection location, page-title panel, unobstructed chapter browsing and responsive overflow.
- Existing E2E journeys must still cover local collection creation, nesting, delete confirmation, backup/restore, details, ratings, tags and reader continuity. Tests needing All Manga management were updated for the Master route.
- Run manual visual comparisons at 320, 390, 768 and 1280 pixels in Sepia, Paper, Charcoal, Midnight, Ocean and Plum; check accessible text contrast, focus/hover, top navigation, private cover loading, modal containment and title wrapping.
- **Unverified at authoring:** CI on this feature SHA, user-authenticated Cloudflare/Hugging Face flows, real private media and manual device screenshots. No feature branch commit alone is proof of a successful deployment.

## Rollback

Keep production `master` unchanged during review. Since the work is isolated in feature branches, the baseline remains available. Do not discard or rewrite personal storage records to make screenshots pass.

### Follow-up cloud correction

The preview owner rejected the earlier lower-right dot change. The underlying issue was an incorrectly copied two-path cloud outline, not the position of the dot. The corrected shared glyph uses the exact upstream closed path from `lucide-icons/lucide` tag `0.577.0` (`icons/cloud.svg`), and the reference Novel CSS dimensions. Regression checks cover all six themes at desktop/mobile widths. No authentication or storage changes.
