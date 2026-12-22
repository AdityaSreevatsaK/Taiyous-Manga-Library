# Manga Reading Journal and personal synopsis

## Current deployed storage (PR #80)

The D1 implementation merged in #73 and #79 is superseded by the merged HF persistence refactor. No production D1 database was confirmed provisioned. No migration or additional database is required for a fresh HF deployment. If the former JOURNAL_DB binding exists, both endpoints deliberately refuse access until the operator verifies and preserves any prior records; never silently abandon an existing database.

The existing private dataset is the only storage provider. The exact writable paths are:
- `data/personal/manga-journal/v1/state.json`: validated schema v1, monotonically increasing Journal version, stable record IDs/revisions, active and removed entries, and idempotency receipts.
- `data/personal/manga-synopsis/v1/<immutable manga ID>.json`: revision-guarded private synopsis overrides, including reset tombstones.

Neither path changes canonical data/library.json, chapter assets, Controller files or other personal fields. Every read first checks the dataset is private and pins to an immutable provider SHA. An explicit EntryNotFound response alone permits an empty initial state. All other missing, corrupt or inaccessible responses fail closed. Writes require existing sealed exact-owner OAuth with write-repos, same-origin JSON marker and exact parentCommit, using the repository's existing HF NDJSON commit protocol. Commit success must be verified by reading exact committed bytes at the returned commit OID. Conflicts and uncertain outcomes require reload; import and restore receipts support replay after an interrupted successful commit. No automatic retry or overwrite. The existing read-only sign-in still permits reads; a write request without scope returns 428 and a reconnect action.

The aggregate Journal is bounded to 4 MiB, 10,000 records and 10,000 receipts, whichever is reached first. This deliberately avoids large-file preupload and sharding complexity for a personal catalogue; future expansion requires a measured, non-destructive sharding plan. Ordinary list and backup remain paginated at 100, import/restore at 50 rows and 64 KiB per request. Backup export is a version-consistent view of active and removed records; recovery only inserts missing IDs. Synopses are separately versioned in HF and not included in Journal JSON export. Retain independent private backups.

## Existing UI contracts

- Separate /journal route, desktop table and responsive cards; Completed, Reading, Dropped, On Hold and Plan to Read; publication state independent.
- Owner-confirmed legacy workbook mapping: Name, Status (publication), Reading status, Last Read, Opinion. Blank reading status = Plan to Read; direct solid RGB yellow title fill = favourite, not rating. Ambiguous values and duplicate titles require review. No existing entries overwritten by spreadsheet imports. No formulas executed.
- Manual CRUD, external IDs, optional HTTPS links, archive link review, device-local preference comparisons; never update archived media or local ratings automatically.
- Details and Master use the same synopsis API. Existing local summary is preserved until explicitly reviewed; demo edits remain device-local. Rating controls aligned; 25 chapters per page.
- Actual production owner sign-in and write/read-back on both devices still require acceptance. CI uses synthetic provider simulation, not live credentials or real private data. Older D1 SQL migrations/scripts are historical and retained for potential manual recovery only, not used in runtime/CI.

## Release and verification

Require exact-head CI, cross-browser regression and live deployed smoke before reporting deployment. Do not enable OAuth scopes, change credentials or import real reading history without explicit authority. If the OAuth application already allows write-repos, use existing /api/auth/login-write; otherwise owner must approve that permission in HF. No new D1 binding or migration. No actual private dataset writes were made by the development sessions. Production owner-authenticated import/write acceptance remains unverified.


## Guided workbook import
The default workflow recognises the owner's legacy five data columns (ignores serial numbers), selects both visible worksheets, and applies the confirmed blank/yellow conventions without manual mapping. Optional column settings are collapsed; changing a source column automatically removes the prior assignment. Review counts and genuine ambiguous rows; duplicate versions must be selected explicitly. One confirmed import processes all ready entries in bounded sequential preview/commit batches, stops on failed requests, reports committed progress, and never overwrites existing records. Source worksheet/physical row labels remain visible; internal row identifiers are unique across sheets. No private workbook or titles are committed to Git. Browser tab titles follow the Novel Library prefix pattern, using TML and current page/title.

Duplicate review groups all spreadsheet versions by normalised title, shows their worksheet and original row, compares the reading status, publication status, last-read chapter, favourite, notes and other differing mapped fields, and allows changing or clearing an explicit choice until import. Missing/ambiguous statuses and already-existing Journal records have separate sections. No automatic merging or overwrite.

## Detail and Master parity
Successful synopsis reads load automatically; reload is offered only on failed read/save. Persistent save labels are removed (demo and real recovery notices remain). Local notes/tags are still local and are not silently migrated. Chapter pagination groups have explicit spacing. Master uses a compact Novel-style unlock card, searchable table and 25-record batches, preserving manga-specific local editors and protected metadata gates. OAuth restores existing sealed sessions, retains a provider-issued refresh token only in the encrypted HttpOnly cookie, renews via same-origin POST when a catalogue, media, Journal or synopsis request finds the session expired, and retries once. An entry being edited is kept if renewal fails. Renewal verifies the same owner and private dataset and cannot widen granted scopes; no refresh token or revoked grant means interactive sign-in is still required. Existing sessions without refresh tokens may need one sign-in. No configuration or dataset changes.

The Manga app has its own confidential OAuth client and cookie, unlike Novel's public-client configuration. Both now honour provider access-token expiry up to 30 days, with a 30-day renewable cookie when a refresh credential is issued. Renewal failure due to service availability is not treated as a missing login; retry without signing out. No scope escalation, credential sharing or token lifetime extension beyond provider validity. A previously discarded/expired token cannot be recovered; one fresh authorisation may be necessary. Actual provider token lifetime and owner browser acceptance remain unverified.
