# ClipRelay Phase 2.6 Cryptographic Foundation Report

**Date:** December 16, 2026
**Scope:** Isolated cryptographic foundation, binary envelope feasibility and lifecycle verification only
**Classification:** CONDITIONAL — VERIFICATION COMPLETE WITH LIFECYCLE LIMITATIONS

## Outcome

Phase 2.6 provided the crypto module. The subsequent integration connects it to the production repository and pending-capture execution paths behind a disabled-by-default activation boundary. Production encryption is not active and no existing data was migrated. UI, consent behavior, transfer strategies, adapters, permissions, network behavior and dependencies remain unchanged.

The foundation uses native Web Crypto AES-256-GCM with fresh 96-bit IVs and 128-bit tags, a non-extractable per-installation CryptoKey, a dedicated `copynext-keyring` IndexedDB database, explicitly versioned binary envelopes and canonical AAD. It fails closed when an encrypted key is missing or invalid. Production encryption remains inactive.

## Implementation map

| Area | Source and functions | Production connection | Status |
|---|---|---|---|
| Types and policy constants | `services/crypto/crypto-types.ts`: envelope, context, key-vault types and size/IV/tag/usage constants | Used by encrypted repositories; activation remains disabled by default | Implemented |
| Typed failures | `services/crypto/crypto-errors.ts`: `CryptoFoundationError`, `cryptoError` | No UI/logging integration | Implemented |
| Canonical AAD | `services/crypto/aad.ts`: `canonicalAadString`, `canonicalAadBytes`, `contextForKey` | Called by `EncryptionService` only | Implemented |
| Envelope format | `services/crypto/encrypted-envelope.ts`: `createEnvelope`, `validateEnvelope`, `envelopeBytes` | Called by `EncryptionService` only | Implemented |
| Binary envelope representation | `services/crypto/crypto-types.ts` and `encrypted-envelope.ts`: `EncryptedEnvelopeV2`, exact `ArrayBuffer` fields, v1 rejection | Used by encrypted repositories; synthetic activation only | Implemented |
| Key vault | `services/crypto/key-vault.ts`: `IndexedDbKeyVault.getActive`, `createOrGetActive`, `reserveEncryption`; `InMemoryKeyVault` is test-only | Encrypted repository uses it behind the activation boundary | Implemented |
| Key lifecycle | `services/crypto/key-manager.ts`: `initialize`, `activeRecord`, `record`, `reserveEncryption`, `validateCryptoKey`, `validateVaultRecord` | Used by encrypted repository when enabled | Implemented |
| Encryption service | `services/crypto/encryption.service.ts`: `encryptBytes`, `decryptBytes`, `encryptText`, `decryptText`, `encryptStructured`, `decryptStructured` | Called by encrypted repositories behind the activation boundary | Implemented |
| Storage-state boundary | `services/crypto/storage-state.ts:inspectStorageState`; `database/encrypted.repository.ts:actualStorageState` | Derives state from actual plaintext/encrypted stores and key-vault readability when enabled | Implemented behind activation boundary |

## Security behavior verified

- First initialization is allowed only for `fresh` or verified `legacy-plaintext`; `encrypted`, `mixed` and `unknown` states fail closed when no key exists.
- The key is generated with AES-GCM/256, `extractable: false`, and exactly `encrypt`/`decrypt` usages. Raw and JWK export are rejected.
- The key vault stores the opaque key ID, structured-cloned CryptoKey and bounded metadata. It stores no raw/JWK key, password, PIN, plaintext payload or key material in messages/logs.
- IndexedDB read-write coordination enforces one active key across concurrent initializers. A process-local Promise is only a single-flight optimization.
- Each encryption reserves durable usage before encryption and generates a fresh random 96-bit IV. The conservative default limit is `2^24` encryptions per key; the operation fails closed at the limit. The residual random-IV collision probability remains part of the threat model and is documented in `ENCRYPTION_ARCHITECTURE.md`.
- AAD binds format, AAD version, record type, record ID, field, parent ID, collection ID, key ID and generation. Wrong context, substitution, modified ciphertext, modified IV and modified authentication data fail authentication.
- Envelope validation rejects extra/missing fields, unsupported format/algorithm, typed-array fields, incorrect IV/tag/size, invalid key IDs and invalid generations. The v2 envelope stores exact binary `ArrayBuffer` fields; legacy v1 base64 envelopes are rejected rather than reinterpreted.
- Whole input bytes are authenticated and restored exactly. No plaintext fallback is present.

## Actual execution and test coverage

The production execution path does not activate this foundation by design. The isolated execution path is:

`EncryptionService.encrypt*` → `KeyManager.activeRecord` → `KeyManager.reserveEncryption` → `IndexedDbKeyVault.reserveEncryption` → fresh IV/AAD → `crypto.subtle.encrypt` → `createEnvelope`

and:

`EncryptionService.decrypt*` → `validateEnvelope` → `KeyManager.record` → canonical AAD → `crypto.subtle.decrypt` → original bytes/text.

Unit coverage is in `tests/unit/crypto-foundation.test.ts` and includes the NIST AES-256-GCM known-answer vector, fixed AAD output, text/structured/binary round trips, exact byte equality, typed-array offsets, zero-byte inputs, IV freshness, tamper and substitution rejection, malformed binary envelopes, usage limits, concurrent reservations, initialization-state behavior, export restrictions, missing-key fail-closed behavior, malformed key metadata, trusted storage-state inspection and eight concurrent initializers sharing one key. Focused result: **18 tests passed**; final full result: **20 test files / 86 tests**.

The actual Chromium feasibility tests are in `tests/browser/crypto-foundation.spec.ts`. They use a temporary profile and the installed Playwright Chromium executable, not Node or a mocked Web Crypto implementation. They verify service-worker and side-panel Web Crypto availability, concurrent initialization from two independent extension pages, binary IndexedDB CryptoKey/envelope persistence, exact 256 KiB attachment bytes, non-extractability, failed raw/JWK export, side-panel close and recovery after a full browser close/relaunch with the same profile. The benchmark compares base64 and binary envelope preparation and measures binary IndexedDB write/read across 3 samples at 100 KB, 1/5/10/20/25 MB, a 30 MB mixed attachment set and 10/100/500/1,000-item synthetic payloads. Result: **2 passed**.

## Validation results

- `npm run compile`: passed.
- `npm run test -- --run`: passed — 20 files / 86 tests; focused Phase 2.6 crypto/storage run passed — 18 tests.
- `npm run test:e2e`: passed — 9 tests, including the synthetic encrypted-repository integration suite and populated-v2/partial-v3 normal-production IndexedDB regressions.
- `npx playwright test tests/browser/crypto-foundation.spec.ts`: passed — 2 tests.
- `npx playwright test tests/browser/privacy-consent.spec.ts`: passed — 1 test; existing consent behavior remains intact.
- `npm audit`: passed — 0 vulnerabilities.
- `npm audit --omit=dev`: passed — 0 vulnerabilities.
- `npm run build`: passed; `.output/chrome-mv3` contains the unchanged six existing permissions. The integrated crypto/repository code is bundled, but the normal production build keeps encrypted storage disabled and does not accept the test-only harness message.
- `git diff --check`: passed for tracked content; new untracked files were separately inspected for whitespace.

The existing browser failures were closed. `tests/browser/extension.spec.ts` failed because its standalone side-panel page became the active tab while consent was granted, and reinjected content code could be pinged before its asynchronous consent read completed. The fixture now keeps the destination active; the content script responds to the non-data `PING` handshake while every data-bearing message remains consent-gated. Both existing performance tests also pass after their fixture explicitly accepts consent and reloads the panel before waiting for the main UI.

## Remaining limitations and next gate

No real collections, items, attachments or pending captures were encrypted or migrated. The isolated integration test uses synthetic records only. Chrome’s unpacked Playwright session did not expose a replacement service-worker event/version after CDP `stopWorker` or `chrome.runtime.reload()`, so independent service-worker termination and extension reload were not claimed as passed. Extension-update key identity cannot be tested without a staged signed/updateable extension package and update channel; it remains a release-gate blocker. Real-user migration rollout, quota recovery and production activation still require review.

The automatic local key protects against copying only the primary application database when the separate key-vault key is unavailable. It does not protect against complete browser-profile theft, malware/OS compromise, a compromised browser, malicious destination websites, or code already trusted by the extension origin. Key loss has no recovery path in this design.

Public activation and real-user migration must remain blocked until a security reviewer approves the threat model, lifecycle/update verification is available, production write-boundary tests are approved, and a clean full E2E/live-destination regression run is completed. Public privacy or Store documentation must not claim encrypted-at-rest production behavior yet.
