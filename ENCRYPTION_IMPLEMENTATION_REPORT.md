# ClipRelay Production Encryption Implementation Report

**Date:** December 16, 2026  
**Status:** CONDITIONAL — encrypted integration implemented for isolated activation; public activation remains disabled

## Outcome

The existing Phase 2.6 AES-256-GCM foundation is now connected to the production repository and capture architecture behind an explicit, disabled-by-default activation boundary. The implementation was exercised only in an isolated Chromium test build with synthetic data. No real browser data was migrated and public production encryption is not active.

The activation boundary is `database/encryption-mode.ts`. `resolveEncryptedStorageMode()` reads the durable `encryptionMeta.activation` record shared by extension contexts. A `migrating` marker blocks normal repository operations; an `encrypted` marker routes all repository reads/writes through encrypted stores; encrypted records without a marker and marker/plaintext mixtures fail closed. Only the isolated test harness calls `enableEncryptedStorageForIsolatedTest()`. Normal production builds leave encrypted storage disabled, so existing application behavior is preserved until independent review and lifecycle gates are closed.

## Production integration

| Area | Implementation | Coverage |
|---|---|---|
| Database schema | `database/db.ts` Dexie v3 adds `encryptedCollections`, `encryptedItems`, `encryptedAttachments`, `encryptedPending` and `encryptionMeta` stores | Existing plaintext stores remain available until migration verification completes |
| Collections | `database/encrypted.repository.ts:encryptedCreateCollection`, `encryptedGetCollection`, `encryptedRenameCollection`, `encryptedDuplicateCollection`, `encryptedDeleteCollection`, `encryptedListCollections` | Names/descriptions are encrypted; IDs, relationships, timestamps and ordering remain structural |
| Items/notes | `encryptedAddItem`, `encryptedAddItemsBulk`, `encryptedAddItemWithBlobs`, `encryptedUpdateItemContent`, `encryptedListItems` | Content, source URLs/titles, roles and source IDs are encrypted |
| Attachments | `encryptAttachment`, `encryptedGetAttachment`, `encryptedListAttachmentsForItem`, `encryptedDeleteAttachment` | Filename, MIME type, checksum and original bytes are separately authenticated; size and relationships remain structural |
| Capture paths | Existing `services/capture.service.ts` routes through repository functions | Selection, clipboard, screenshots, files, PDFs and notes use the same encrypted repository when enabled |
| Pending captures | `database/pending-capture.repository.ts` | New and legacy `cliprelay_pending_capture` values are encrypted into IndexedDB and plaintext is removed only after read-back verification |
| Transfers | `services/transfer.service.ts` uses decrypted repository reads when encrypted mode is enabled | Destination websites still receive original readable text and file bytes; transfer engine and adapters were not rewritten |
| Activation | `database/encryption-mode.ts`: `resolveEncryptedStorageMode`; `database/encrypted-types.ts`: `EncryptionActivationRecord` | Durable `migrating`/`encrypted` state is shared across contexts; default is disabled and no UI or public runtime message enables it |

The v2 binary envelope is used for all encrypted fields. Sensitive values are not used as indexes in encrypted stores. Structural indexes are limited to IDs, ownership, ordering, timestamps and attachment size.

## IndexedDB regression correction

The release-candidate regression was caused by schema drift at native Dexie version 3. A prior v3 candidate could open a database with the legacy stores and only a subset of the encryption stores. Dexie does not rerun a version-3 declaration when the native database is already at version 3, so `database/encryption-mode.ts:resolveEncryptedStorageMode()` failed at `db.encryptionMeta.get('activation')` (and its encrypted-store count reads) with `NotFoundError` before the plaintext repository transaction began. This affected `listCollections`, `addItemWithBlobs`, `saveCaptureToCollection`, `saveFilesToCollection`, screenshot capture and pending-capture resolution even though public encryption was disabled.

`database/db.ts` now adds a forward-only Dexie v4 declaration containing every legacy and encrypted store. It is idempotent for complete v3 databases and creates only missing stores for partial v3 databases. It does not clear, reset or delete any stores or records. The new normal-production regression fixture seeds both a populated v2 database and a partial native v3 database, opens the current production extension, verifies the legacy records remain visible, creates a new collection, confirms all eight required stores exist after upgrade, and observes no IndexedDB errors.

The remaining runtime failure had a separate transaction-scope cause: plaintext item transactions called `touchCollection()`, which called `resolveEncryptedStorageMode()` again while the parent transaction was active. Dexie reused the parent transaction, whose scope did not include `encryptionMeta`, and the nested mode check reached `IDBTransaction.objectStore()` with the wrong scope. `database/item.repository.ts` now updates the already-declared `collections` store directly inside each plaintext transaction. This preserves atomic timestamp updates without opening a nested mode-resolution transaction. The normal production v2 regression now also saves a note through `saveCaptureToCollection()` after upgrade.

## Trusted state and key lifecycle

`database/encrypted.repository.ts:actualStorageState()` derives the initialization state from actual plaintext/encrypted store counts, migration metadata and key-vault readability. It passes that result to `KeyManager`; callers cannot provide an arbitrary storage-state label. Missing keys for encrypted records fail closed, and no replacement key is generated.

The key remains the non-extractable per-installation AES-256-GCM key in `copynext-keyring`. Encryption reserves durable usage before each operation. Tampered ciphertext returns authentication failure; malformed or missing key records fail closed.

## Resumable migration

`database/encrypted.repository.ts:migratePlaintextToEncrypted()` performs the following sequence:

1. Establishes/retrieves the authoritative key before publishing the running migration marker.
2. Acquires a durable migration lease in `encryptionMeta`.
3. Encrypts collections, items and attachments in bounded batches.
4. Preserves plaintext records if any encryption, transaction or verification step fails.
5. Verifies record counts, relationships and exact attachment bytes by decrypting the encrypted blobs.
6. Removes plaintext stores only after all verification passes and records migration completion.
7. Resumes from existing encrypted records after a synthetic interruption without duplicating records.

The isolated Chromium test demonstrated an interruption after one collection, preservation of all three plaintext records and one encrypted record, successful resume, final plaintext count zero, exact collection/item/attachment relationships, exact attachment bytes, tamper rejection and missing-key rejection. It also verified durable activation after resetting the in-memory mode, expired-lease recovery, concurrent migration attempts, blocking during migration, injected transaction failure and injected `QuotaExceededError` failure. Real-user migration was not run; genuine disk-quota exhaustion and externally forced transaction abort remain environment-dependent follow-up tests.

## Pending-capture migration

`database/pending-capture.repository.ts:getPendingCapture()` detects a legacy plaintext Chrome local-storage capture when encrypted mode is enabled, encrypts it into `encryptedPending`, verifies the decrypted value, and removes the legacy key. New writes use `setPendingCapture()` and do not write plaintext local-storage capture content.

## Tests

Added `tests/browser/encrypted-repository.spec.ts`, executed against a separate `wxt build --mode test` package. It covers plaintext synthetic database seeding, interrupted and resumed migration, durable activation across an in-memory reset, expired leases, concurrent migration attempts, migration-operation blocking, injected transaction/quota failures, count and structural-record verification, encrypted collection/item/attachment writes and reads, exact attachment bytes, encrypted pending captures and legacy pending-capture conversion, ciphertext tamper rejection, and missing-key fail-closed behavior. `tests/browser/legacy-db-regression.spec.ts` exercises the normal production build against populated v2 and partial native v3 databases.

Current validation:

- `npm run compile`: passed.
- `npm run test -- --run`: **20 files / 86 tests passed**.
- Isolated encrypted repository Chromium test: **1 passed**.
- Legacy normal-production IndexedDB regression: **2 passed** (populated v2 and partial native v3 fixtures).
- Full Chromium E2E regression: **9 passed** (the existing 7 plus two legacy-database regression cases), including the rebuilt production artifact after the transaction-scope correction.
- `npm run build`: passed.
- `npm audit`: 0 vulnerabilities.
- `npm audit --omit=dev`: 0 vulnerabilities.
- `git diff --check`: passed, with only existing CRLF conversion warnings for previously modified files.

## Production package and compatibility

The normal `.output/chrome-mv3` package was rebuilt. Its permissions remain `storage`, `contextMenus`, `activeTab`, `scripting`, `sidePanel`, `tabs` and `<all_urls>`. No dependency, permission, backend, telemetry, password/PIN flow, transfer strategy, adapter, HTTP behavior or UI layout was changed.

The encrypted code is bundled because repositories are now integrated, but the normal build does not enable the test harness or encrypted activation. The test-only harness is a test-mode-only dynamic module: production artifact inspection found **zero** `ENCRYPTED_STORAGE_TEST`/harness hits, and no test endpoint is available in the normal build.

## Production activation procedure

This release candidate intentionally has no public activation switch. After independent review and lifecycle approval, the release controller must:

1. Block downgrade/rollback to versions that do not understand `encryptionMeta.activation` and keep the extension update identity stable.
2. Run the encrypted migration only in an approved release build, with user consent and a recoverable rollout/rollback plan.
3. Allow `migratePlaintextToEncrypted()` to complete; it publishes `activation.state = 'encrypted'` only after authenticated record, relationship and byte verification.
4. Restart/open an independent extension context and verify it resolves the durable marker and reads encrypted records before declaring activation complete.
5. Keep the public privacy and Store disclosures synchronized with the actual activated release.

This candidate does not perform step 2 automatically and does not migrate real user data.

## Lifecycle and release blockers

Synthetic browser restart and concurrent repository operations are covered by the existing foundation tests and the isolated migration test. Independent service-worker termination/restart, genuine extension reload and stable-identity signed extension update/rollback remain unverified in this environment. No claim is made for those cases. An older extension binary cannot be forced by a newer binary to honor a marker it does not understand; downgrade prevention/update sequencing is therefore a release-control requirement, not something this JavaScript layer can guarantee retroactively.

Independent cryptographic review is also still outstanding. The automatic local-key model does not protect against full browser-profile compromise, malware/OS compromise or trusted extension-origin compromise; loss of the non-extractable local key is unrecoverable without a separately approved recovery design.

`PRIVACY.md`, `SECURITY_AUDIT.md` and `CHROME_WEB_STORE_COMPLIANCE.md` were not changed to claim public encryption because normal production activation is disabled. Public release and real-user migration remain blocked until independent security approval, lifecycle/update verification, downgrade prevention/update sequencing and a release-approved migration rollout plan are complete.

**Release recommendation: CONDITIONAL — isolated encrypted integration is demonstrated, but production activation and real-user migration remain blocked.**
