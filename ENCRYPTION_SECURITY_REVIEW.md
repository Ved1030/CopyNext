# ClipRelay Phase 2.6 Cryptographic Security Review

**Review date:** December 16, 2026
**Repository revision:** working tree after Phase 2.6 isolated lifecycle verification work
**Classification:** CONDITIONAL — VERIFICATION OR LIFECYCLE ISSUES REMAIN

## 1. Executive summary

The isolated Phase 2 foundation is technically sound for its stated scope. No unresolved critical or high-severity cryptographic defect was found. A published AES-256-GCM known-answer vector, typed-array offset handling, zero-byte payloads, strict AAD/envelope validation, cross-extension-page initialization, durable usage reservation, browser restart persistence and full existing E2E regression coverage now pass.

The Phase 2.6 focused checks pass: **18 crypto/storage unit tests** and **2 Chromium foundation tests**. Final validation passed with **20 unit test files / 86 tests** and **9 browser E2E tests**, including the synthetic encrypted-repository integration suite and normal-production v2/partial-v3 IndexedDB regressions.

Phase 2.6 remains conditional because this Chromium/Playwright unpacked-extension environment did not expose a verifiable replacement service-worker version after forced worker termination or `chrome.runtime.reload()`. Extension-update identity was not tested because the repository has no staged signed update package/channel. These are lifecycle verification gaps, not claims of successful update compatibility.

Production encryption remains inactive. No existing records were migrated.

## 2. Repository baseline

- Revision recorded before review: `8088dc037c6ea3d46c4b1aab1d2337335d651dcb5`.
- The current task adds encrypted repository/schema integration behind a disabled-by-default activation boundary; no real-user records were migrated.
- Phase 2.5 production changes are limited to the non-data `PING` readiness handshake in `entrypoints/content.ts`. It does not expose content or bypass consent: `entrypoints/background.ts` still requires accepted consent before `ENSURE_CONNECTION`, and content data messages remain gated.
- Test fixtures were corrected to preserve the destination as the active tab while consent is granted and to reload the panel after setting persisted consent.
- No UI, CSS, branding, collections, stored files, permissions, dependencies, privacy consent rules or transfer strategies were changed; the authorized encrypted schema/repository layer was added only for isolated activation.

## 3. Findings by severity

| Finding | Severity | Source/function | Impact | Remediation/status |
|---|---|---|---|---|
| Legacy base64 envelope representation had avoidable allocation overhead | Low, isolated optimization | `services/crypto/encrypted-envelope.ts:createEnvelope`, `validateEnvelope` | Base64 adds about one third to ciphertext representation and requires encode/decode allocations | Replaced only in isolated foundation with explicitly versioned binary `cliprelay.enc.v2`; old v1 is rejected, and production remains unchanged |
| Storage state is an explicit initialization input | Medium, release gate | `services/crypto/key-manager.ts:initialize`; `database/encrypted.repository.ts:actualStorageState` | A caller must not assert `legacy-plaintext` without inspecting all stores | Integration derives state from actual plaintext/encrypted stores and key-vault evidence; real-user rollout still requires review |
| Random-IV collision probability is residual, not zero | Medium, documented limitation | `services/crypto/encryption.service.ts:encryptBytes` | Random 96-bit IVs have a nonzero collision probability | Durable `2^24` reservation limit, fresh IV per attempt and no automatic reset/rotation; no mathematical uniqueness claim |
| Key-vault rollback can roll back usage metadata | Medium, future release risk | `services/crypto/key-vault.ts:reserveEncryption` | Restoring an older browser profile can restore older key/counter state; local-only storage cannot prove freshness | Phase 3 must define rollback detection/rotation policy before production activation |
| Independent worker termination and extension update not externally verified | Medium, verification gap | `tests/browser/crypto-foundation.spec.ts` | This environment cannot prove key recovery across those lifecycle events | Exact Chromium blocker recorded; do not claim these cases passed |

No critical or high-severity foundation finding remains.

## 4. Cryptographic implementation review

`services/crypto/encryption.service.ts` uses native `crypto.subtle.encrypt/decrypt` with AES-GCM, a 256-bit generated key, 12-byte random IVs and 128-bit tags. `crypto.getRandomValues` is used for key IDs and IVs. Web Crypto returns ciphertext concatenated with the authentication tag, and `createEnvelope` preserves that representation; tests confirm ciphertext length equals plaintext length plus 16 bytes.

The unit suite now covers the NIST CAVP AES-256-GCM empty-payload vector (`530f8afbc74536b9a963b4f1c4cb738b`), Unicode text, structured JSON, zero bytes, non-zero typed-array offsets, exact binary equality, wrong key, ciphertext/IV/AAD/generation/collection tampering, fresh IVs and usage exhaustion. No plaintext fallback or unauthenticated plaintext return path exists.

`services/crypto/encrypted-envelope.ts` strictly validates the exact v2 field set, algorithm, IV length, minimum tag length, key ID grammar, generation and declared ciphertext length. `iv` and `ciphertextAndTag` are `ArrayBuffer` values suitable for IndexedDB structured clone. `Uint8Array` inputs are normalized to their exact byte range before envelope creation; validation rejects typed-array fields and the old `cliprelay.enc.v1` representation. The AAD format is also bound to v2, so old envelopes are not silently reinterpreted.

## 5. AAD and envelope review

`services/crypto/aad.ts` serializes an ordered JSON array with explicit fields for version, format, record type, record ID, field, parent ID, collection ID, key ID and generation. JSON escaping avoids delimiter ambiguity. Tests cover record identity, field purpose, ownership, generation, Unicode/separators, empty fields, null versus undefined behavior and invalid/oversized context values.

The encrypted repository derives contexts from trusted record IDs and relationships. Collection rename, item edit, collection/item duplication, collection moves, attachment ownership changes and generation changes create a new generation and re-encrypt with a fresh IV and freshly derived AAD. AAD does not prevent restoration of an older valid local database; trusted freshness/rollback state is still required before real-user activation.

The isolated envelope is a structured-clone object with binary `ArrayBuffer` `iv` and concatenated `ciphertextAndTag`; `ciphertextByteLength` must equal the stored binary length. The v2 representation is explicitly versioned and does not read v1 base64 records. In the synthetic benchmark, 100 KiB ciphertext is 102,416 bytes versus 136,556 base64 characters, and 25 MiB ciphertext is 26,214,416 bytes versus 34,952,556 base64 characters. The encrypted schema and repository integration are now present, but no real production records exist and the activation boundary remains disabled.

## 6. Key-vault and concurrency review

`services/crypto/key-vault.ts` uses the dedicated `copynext-keyring` IndexedDB database and an active-status index. `createOrGetActive` is coordinated by a read-write transaction and rejects multiple active records. `KeyManager.validateCryptoKey` and `validateVaultRecord` require secret AES-GCM/256, `extractable === false`, exactly `encrypt`/`decrypt` usages, active status, version 1 metadata and bounded safe counters.

Unit tests verify fresh, legacy-plaintext, encrypted, mixed and unknown states, missing-key fail-closed behavior, no replacement key, export failure, malformed envelope/key metadata handling and 12 genuinely concurrent manager initializers sharing one authoritative in-memory-vault record. The browser test verifies two independent extension pages initialize the same synthetic IndexedDB key record, rather than relying only on calls in one JavaScript context.

The key manager does not expose a runtime decrypt endpoint, content scripts never import this module, and no key material is logged or placed in Chrome local storage. The repository determines actual storage state from database records before permitting first-key creation; an arbitrary caller-supplied label is not evidence. Normal production activation remains disabled.

## 7. Nonce accounting review

`KeyManager.reserveEncryption` delegates to `IndexedDbKeyVault.reserveEncryption`, which increments the durable count inside the same IndexedDB read-write transaction before Web Crypto encryption. The default limit is `2^24`. At the limit, the operation fails with `KEY_USAGE_LIMIT_REACHED`; it does not replace the key. Interrupted operations conservatively consume a reservation, and retries generate a new IV. Existing ciphertext remains decryptable because decryption does not reserve encryption budget.

Malformed, negative, non-safe, missing and exhausted counters fail closed. The residual random-IV collision probability is nonzero and is not described as guaranteed uniqueness. NIST SP 800-38D remains the applicable GCM reference; NIST has announced a revision process, so Phase 3 release review must re-check current guidance.

Future key rotation must use a new key ID, preserve old-key decryptability until all records are migrated and atomically record the active generation. No production rotation was implemented.

## 8. Chrome lifecycle evidence

Passed in actual Chromium with an isolated temporary profile:

- Web Crypto in MV3 service worker and side panel.
- Non-extractable CryptoKey persistence in IndexedDB.
- Side-panel close and reopen behavior.
- Two independent extension pages concurrently initializing one active key.
- Full browser close/relaunch using the same profile, with the same key ID and decryptable synthetic record.
- Non-extractability and failed raw/JWK export after restoration.
- Exact 256 KiB synthetic attachment-byte restoration through binary IndexedDB fields.
- Binary envelope field types, ciphertext-length accounting, tamper rejection and wrong-context rejection.

Not passed and not claimed:

- Independent service-worker termination/restart. CDP `Target.closeTarget` and `ServiceWorker.stopWorker` did not expose a new running target/version in this unpacked session.
- Extension reload. `chrome.runtime.reload()` closed the old worker without a replacement Playwright `serviceworker` event.
- Simulated extension update with unchanged identity. No signed/staged update package or update channel is available in this repository.

These are exact environment blockers, not skipped assertions hidden as passes.

Reproducible manual follow-up for the blocked lifecycle cases: launch an isolated Chrome profile with the unpacked `.output/chrome-mv3` extension, open `chrome://extensions`, enable Developer mode, open the extension service worker’s DevTools, terminate the worker, then trigger a new side-panel/runtime event and record the key ID plus synthetic decrypt result from the test-only harness. Repeat with a staged extension package whose update preserves the extension identity and install/update channel, then verify the same key ID and v2 envelope recovery before and after update and rollback. No manual run was performed for this report, so this procedure is not a pass claim.

## 9. E2E regression closure

The original `ENSURE_CONNECTION` failure was reproducible at `tests/browser/extension.spec.ts:34`. The fixture had opened the side-panel as a separate page, making it the active tab while `SET_PRIVACY_CONSENT` was sent. The background correctly sent the consent update to the active tab, leaving the destination content script blocked. After the fixture kept the destination active, a second recovery race appeared: dynamically reinjected content code received `PING` before its asynchronous consent read completed.

The smallest correction was to treat `PING` as a non-data readiness handshake in `entrypoints/content.ts`; the background still enforces consent before `ENSURE_CONNECTION`, and all capture/transfer messages remain gated. Existing sender validation and destination checks were not weakened.

The full Playwright suite now passes: **9 passed, 0 failed, 0 skipped, 0 incomplete**. This includes connection recovery, mixed transfer, attachment-only transfer, no-submit behavior, both performance tests, privacy-consent regression, the synthetic encrypted-repository migration/read/tamper/key-loss suite, and the populated-v2/partial-v3 normal-production IndexedDB regressions.

## 10. Performance E2E and crypto benchmarks

Existing performance E2E passed with all assertions. Controlled transfer verified 100 KiB, 1 MiB, 5 MiB, 10 MiB and 20 MiB attachments plus multiple attachments. Large-collection loading verified 10, 100, 500 and 1,000 synthetic items. The tests preserve metadata-only state, lazy Blob retrieval, cursor statistics, bounded discovery and release behavior.

The isolated crypto benchmark uses 3 samples per size, durable synthetic IndexedDB reservation, random input preparation, AES-GCM encryption, both base64 and binary envelope construction/validation, binary IndexedDB write/read, decryption and exact byte comparison. Values below are median/p95 milliseconds from the same Chromium run. The base64 columns are the comparison baseline; the binary columns are the isolated v2 representation. IndexedDB timings are measured for the binary path only.

| Plaintext | Base64 build | Base64 validate | Binary build | Binary validate | IDB write | IDB read | Binary round trip |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 KiB | 2.9/4.7 | 1.5/2.7 | 0.0/0.0 | 0.0/0.0 | 4.4/4.8 | 1.2/1.4 | 13.2/17.8 |
| 1 MiB | 20.8/20.9 | 15.0/20.9 | 0.0/0.1 | 0.0/0.0 | 6.6/6.9 | 3.4/3.6 | 81.9/94.1 |
| 5 MiB | 124.3/138.7 | 71.5/79.5 | 0.0/0.1 | 0.0/0.0 | 23.1/24.8 | 10.3/11.8 | 348.3/355.1 |
| 10 MiB | 269.9/282.0 | 142.1/148.0 | 0.0/0.0 | 0.0/0.0 | 43.5/48.2 | 17.1/22.1 | 691.7/693.7 |
| 20 MiB | 463.8/501.0 | 267.2/279.0 | 0.0/0.0 | 0.0/0.0 | 79.8/86.2 | 38.8/40.6 | 1,292.3/1,367.3 |
| 25 MiB | 568.0/581.5 | 337.3/337.4 | 0.0/0.0 | 0.0/0.0 | 83.0/83.4 | 38.7/40.5 | 1,544.6/1,597.3 |

A 30 MiB three-attachment set completed exact binary round trips in 364.1 ms in the final full E2E run. Collection timings were 0.2/0.4 ms, 0.1/0.2 ms, 0.6/0.8 ms and 1.1/1.1 ms median/p95 for 10/100/500/1,000 synthetic items. Heap readings changed from 3.2 MB to 290.7 MB in Chromium, but are not treated as reliable peak-memory measurements; the benchmark does not claim a peak-memory bound. Benchmark results vary materially with browser/host load.

## 11. Failure/concurrency tests

Passed: tampered ciphertext/tag/IV/AAD, wrong key, record substitution, unsupported v1 envelope, malformed binary fields, inconsistent length, invalid context, missing key, encrypted/mixed/unknown state, no replacement key, malformed key metadata, usage exhaustion, concurrent reservations at the limit, exact attachment-byte equality through IndexedDB, concurrent initialization and duplicate operation behavior in existing regressions. Faults exercised are deterministic validation/key-vault simulations; real browser quota exhaustion, transaction abort and profile rollback are not claimed.

Not fully exercised against a real production vault: browser quota fault injection, forced IndexedDB transaction abort during reservation, profile rollback and update rollback. These require a dedicated Phase 3 test harness and must preserve the last valid record.

The isolated key-exhaustion policy is fail-closed: a durable reservation at `2^24` rejects with `KEY_USAGE_LIMIT_REACHED`, never resets the counter and never creates a replacement key. A failed or interrupted encryption consumes its reservation conservatively; retrying uses a fresh IV. Rollback policy is also fail-closed for Phase 3 planning: a restored or stale key-vault/counter state must not silently continue encryption, rotate automatically or overwrite ciphertext. Production freshness/rollback detection and recovery are not implemented in this phase.

## 12. Production isolation verification

The generated `.output/chrome-mv3` manifest remains unchanged with permissions `storage`, `contextMenus`, `activeTab`, `scripting`, `sidePanel`, `tabs` and `<all_urls>`. No new dependency, remote executable code, telemetry endpoint or public test endpoint was added. The crypto/repository code is bundled for the disabled integration, but normal production mode does not enable encrypted storage or the test harness.

`npm audit` and `npm audit --omit=dev` both report zero vulnerabilities. No key/plaintext logging was added.

## 13. Files created or modified

Created/maintained in the encryption scope:

- `services/crypto/{aad,crypto-errors,crypto-types,encrypted-envelope,encryption.service,key-manager,key-vault,storage-state,index}.ts`
- `tests/unit/crypto-foundation.test.ts`
- `tests/browser/crypto-foundation.spec.ts`
- `tests/browser/encrypted-repository.spec.ts`
- `database/encrypted-types.ts`
- `database/encryption-mode.ts`
- `database/encrypted.repository.ts`
- `database/pending-capture.repository.ts`
- `ENCRYPTION_ARCHITECTURE.md`
- `ENCRYPTION_FOUNDATION_REPORT.md`
- `ENCRYPTION_SECURITY_REVIEW.md`

Targeted regression changes:

- `entrypoints/content.ts`: non-data `PING` readiness ordering.
- `tests/browser/extension.spec.ts`: active destination during consent setup.
- `tests/browser/performance.spec.ts`: explicit isolated consent setup and benchmark progress logging.
- `database/db.ts`, `database/{collection,item,attachment}.repository.ts` and `database/index.ts`: encrypted schema and repository branches behind the disabled activation boundary.
- `services/transfer.service.ts`: encrypted-mode reads use the same transfer path and lazy attachment repository.
- `entrypoints/background.ts`, `entrypoints/popup/App.tsx` and `entrypoints/sidepanel/App.tsx`: encrypted pending-capture path and isolated test harness.

No UI, CSS, layout or branding files were changed. The database/repository and pending-capture integration files above were changed as authorized for this task; no real browser data was migrated.

## 14. Required approvals and remaining risks

An independent security reviewer with applied cryptography experience must review the key lifecycle, envelope/AAD format, random-IV accounting, rollback behavior, migration transaction boundaries and error handling. Automated tests are not a cryptographic certification.

Developer approval is still required for the automatic-key threat model, unrecoverable key-loss behavior, metadata leakage, binary production envelope schema, rollback detection, consent disclosure impact and update compatibility strategy.

## 15. Phase 3 readiness

**CONDITIONAL — VERIFICATION OR REGRESSION ISSUES REMAIN.**

Public activation and real-user migration must not start until the independent service-worker lifecycle and extension update tests have an executable Chromium/update-channel design and a security reviewer approves the threat model. Encrypted repository integration and synthetic migration are implemented behind the disabled activation boundary; production rollout remains out of scope until those gates close.
