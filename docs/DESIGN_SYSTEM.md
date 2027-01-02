# Visual, interaction and accessibility system

## Product direction

The approved direction is a warm, restrained editorial personal library. Use the Novel Library as the current visual reference for shared chrome, hierarchy and interaction patterns. Manga-specific image reading and domain controls remain Manga-owned.

Do not revert to the early navy/teal scaffold palette or approximate already-approved components from memory. Inspect current Manga source and, for parity work, the corresponding current Novel source.

## Brand and shared chrome

- Product name: Taiyou's Manga Library.
- Use the approved transparent Taiyou Sun mark and light/dark SVG tab favicons; installed PWA icons remain unchanged.
- Full-width two-row header; no persistent sidebar.
- The cloud status control is immediately after the brand wordmark, with a green/red status dot. The icon and dot are a real interactive connection control, not decoration.
- Search, compact theme disclosure and utility controls retain their positions and accessible names. Advanced search follows Novel: 16px search icon, 12px/650 label, 8px gap, 9px 12px padding and 10px radius; label hidden at <=1100px. Use Manga semantic colours and visible focus.
- Six visible primary shelves: Home, Currently Reading, Trying Out, Available Offline, Finished, All Manga. Journal is a separate route, not a primary shelf. Analytics is inside Master Controls; legacy To Be Read state is preserved without a primary tab.
- Centred footer: © [year] Taiyou's Manga Library · Created by Taiyou, with Back to Taiyou Hub outside immersive reader.

## Themes and colour

Eight persisted themes:
1. Sepia (default)
2. Paper
3. Charcoal
4. Midnight
5. Ocean
6. Plum
7. Night
8. Sage

Use the existing semantic CSS variables and theme classes in src/styles.css. Do not hard-code one theme's surface/text colour into a component that should adapt across all eight. Maintain legible contrast for muted text, ribbons, disabled states, focus rings and interactive controls. Opening the theme picker must not change the selected theme.

## Home and covers

- Editorial hero uses three distinct manga covers.
- The centre cover is selected initially.
- Hover/focus on another cover updates the featured title, creator, synopsis and actions.
- Keep all covers contained in their intended portrait frames; never allow object-fit/transform styling to crop or escape the frame unexpectedly.
- Verify full desktop, split-screen and narrow phone layouts.
- Cover images should remain legible at a useful scale; do not enlarge artwork until only a small part of the cover is visible.

## Details and reader

Use Novel's approved details header/card hierarchy, real Lucide SVG paths, section spacing, scrollable synopsis, chapter-list icons and return-to-top behaviour. Keep manga-specific publication ribbons, chapter ordering and image reader.

The reader displays the entire chapter in one continuous vertical flow. Previous/Next controls navigate chapters only. Preserve image aspect ratio and bounded decoding. Do not port Novel's EPUB page controls.

Series details and Shelf stay in a 52px bar at the top of the reader at every scroll position, also in focus view, so leaving a chapter does not need a scroll back to page 1, which would save page 1 as the reading place. `.vertical-page` has a matching `scroll-margin-top`; change both together. Focus view stays with the reader options, because entering fullscreen starts at the top of the chapter.

Show 25 chapters per page, spaced First/Previous and Next/Last controls, aligned ratings and no redundant saved labels. Only show synopsis reload when recovery is needed. Use dynamic TML - Page name browser titles.

Publication ribbons are separate from personal reading shelf state. Do not label a manga Finished solely because its publication is complete.

## Master and analytics

Use the Novel Settings2 control and full-width Master layout with compact unlock, searchable records table and 25-record batches. Analytics is password-free; owner source corrections remain protected.

The Analytics landing view follows the Novel composition:
- Active app time, Reading time, Offline app time and Today metrics.
- Paired active-app and reading bars over the last 14 days.
- A dynamic date label every three days, including today.
- Most read manga list.
- Compact device-only privacy controls.
- Manga-specific catalogue and journal insights remain available under a collapsed More manga insights disclosure.

## Journal

Prefer guided upload, readable summary and explicit confirmation; hide advanced mapping by default. Compare duplicate versions grouped by title with differences and original worksheet/row. Separate unclear statuses and never invent or overwrite records. See MANGA_READING_JOURNAL.md.

## Notifications and feedback

Use the accessible top-right stacked notification treatment, with matching colours and automatic dismissal. The current toast lifetime is 4.5 seconds and stale notices are cleared on navigation. No browser-native alert/confirm dialogs. Every action needs a real result, success/error feedback and a keyboard-operable control.

## Responsive and accessibility requirements

Test at 320, 375, 390, 740, 768, 900 and 1280 px as appropriate. Use 320/390/768/1280 as the minimum acceptance set. Check split-screen and landscape layouts, safe areas, no horizontal overflow, readable cover titles, dialogs, menus and chapter controls.

Use semantic landmarks, labelled form controls, visible keyboard focus, correct focus order, accessible status messages, reduced-motion support and text alternatives for meaningful cover images. Colour alone must not convey connected/disconnected or publication state. Do not claim WCAG compliance without an actual audit.

## Performance

Lazy-load off-screen covers, deduplicate image requests, use the bounded private cover cache, limit page request concurrency and decoded image count, and keep Master code lazy-loaded. Measure bundle/network impact. Preserve scripts/check-bundle.mjs budgets unless measured evidence supports a narrowly justified adjustment.

## 30 November 2026: Night, Sage and desktop details hero

Night (#000000 canvas) and Sage (muted green) extend the existing six themes without changing stored IDs or defaults. Night changes the reader surround only, never inverts or filters original manga page pixels. The desktop details hero uses Novel's viewport-wide composition with a 24px outer gutter and cover up to 290px wide (2:3); the cards below remain constrained. Mobile retains its responsive layout.

## Glowing native scroll spine

Adapted from Novel Library [PR #157](https://github.com/AdityaSreevatsaK/Taiyous-Novel-Library/pull/157), using Manga's eight distinct palette tracks and thumb/glow colours in `src/scroll-spine.css`. Chromium/WebKit receive rounded static gradients and an inset glow that intensifies on hover/drag; Firefox receives native theme colours. Main document track is 18px, nested tracks 10px, fullscreen reader 12px where supported. Ordinary manga reading scrolls the document, not an EPUB container. All app descendants inherit the palette, including lazy Journal/Master panels. Forced colours restore native controls. Mobile/OS overlay visibility remains browser-controlled. No custom scrolling, animation, extra JS, reader position or data changes. Physical Safari/mobile appearance still requires device acceptance.

## Library startup

Follow Novel's theme-aware centred opening screen: four-point symbol, product name and opening message. Render neither navigation nor sample/private content before the initial owner session/catalogue check resolves (including automatic eligible renewal). No artificial minimum display duration. Hosted entry restores the owner session or automatically starts OAuth once after confirmed absence. Errors/offline/blocked storage show recovery, and explicit sign-out stays signed out. No hosted sample catalogue or switch; local synthetic fixtures remain for tests. A 30-second startup request budget bounds network waits, including direct bookmarked chapter preparation.

Details navigation resets document scroll before paint, on screen identity/readiness rather than cover or metadata changes. Reader resume remains independent. See ARCHITECTURE.md.
