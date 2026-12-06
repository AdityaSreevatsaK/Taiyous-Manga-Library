# ADR-010: Independent private HF JSON for Reading Journal and personal synopsis

**Status:** Accepted, implemented and deployed (PR #80; verified baseline #83, 6 December 2026).

## Context

The owner requested a private reading-history Journal independent of media archives and cross-device personal synopsis edits. D1 was initially implemented in #73/#79, but the owner preferred the existing Novel Library pattern to avoid an additional database and operational complexity.

## Decision

Use the existing dedicated Manga OAuth client and private HF dataset. Store Journal v1 aggregate and per-manga synopsis v1 documents under fixed data/personal paths. Preserve source catalogue and original media. No D1 binding for new deployments. Continue using local storage for archive progress, annotations, shelves, collections and analytics; no implicit linking or overwrite of those fields.

## Safety and limits

All reads verify private access and immutable revision; only explicit EntryNotFound permits bootstrap. Same-origin writes require owner session and write-repos scope, exact parentCommit, runtime validation and immutable read-back. Journal revisions/tombstones, import receipts and recoverable missing-ID restores preserve identity; aggregate cap 4 MiB/10,000 records/10,000 receipts. See ../MANGA_READING_JOURNAL.md for authoritative paths, limits and import rules.

No actual production D1 provisioning was confirmed. Historical D1 migrations/scripts remain for recovery; a detected binding fails closed pending explicit preservation/review. Local synopsis copies are explicitly reviewed before migration. No production data migration is assumed. Do not revert to D1 or overwrite HF personal records as a routine rollback. Revert application code only with compatible storage contract and verified backup; any data recovery requires separate authorisation.

## Verification

Synthetic real-handler HF tests, browser workflows, exact-head CI and deployed smoke passed for #83. Real owner-authorised cross-device write/read-back and account-level checks remain separate. No external runtime dependencies or provider scope expansion were introduced by the architecture decision.
