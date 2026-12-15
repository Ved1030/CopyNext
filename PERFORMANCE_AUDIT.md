# ClipRelay Performance Audit

Audit date: 2026-12-16  
Audited revision: `f6a443f` plus the existing security changes and this worktree's performance changes.  
Environment: Windows, Node `v22.17.1`, npm `10.9.2`, Chromium `1259`, headless controlled fixtures, one worker.  
Method: source inspection, production builds, existing unit/regression tests, and reproducible Playwright fixtures using synthetic files and isolated extension profiles. No live destination was used.

## Executive summary

The baseline had two concrete memory-retention problems in the local data path: the side panel loaded full attachment records, including Blobs, into React state even though it only displays metadata, and collection/storage statistics materialized every attachment Blob with `toArray()`. Destination discovery also rebuilt the complete open-shadow-root and permitted-iframe root list multiple times per capability pass. Collection refresh could trigger a duplicate item query during startup.

Implemented optimizations are narrow and preserve the UI, CSS, layout, branding, IndexedDB schema, stored records, permissions, security validation and transfer strategies:

- `listItems()` now streams attachment records and returns metadata-only objects to the side panel.
- Collection statistics and storage usage use Dexie cursor iteration rather than retaining all attachment records in arrays.
- Collection duplication batches its source-attachment read instead of issuing one attachment query per item.
- New-item attachment deduplication uses an in-memory checksum/size set instead of re-reading the same empty item index for every attachment.
- Transfer formatting retains metadata while releasing Blob-bearing records after each selected attachment is base64 encoded.
- Composer/capability discovery reuses one root snapshot per pass; dynamic file-input observation coalesces mutation scans and disconnects on settlement.
- Collection refresh avoids loading the same selected item list both inline and through the selection effect.

The 66 existing unit tests remain passing. A new controlled Chromium benchmark covers transfer sizes, multiple attachments and 10/100/500/1,000-item synthetic collections. The measured 1–10 MB transfer timings improved in the controlled run; 20 MB was effectively unchanged. Heap readings remained noisy and did not demonstrate a leak fix, so no memory reduction claim is made from them.

## Baseline and optimized benchmarks

The transfer benchmark uses the same local HTML fixture, one Chromium worker and one sample per metric. Timings include extension message handling, base64 decoding/File reconstruction, destination dispatch and fixture acknowledgement; they do not include a real destination upload. The service-worker and page-load timings are startup-noise sensitive.

| Metric | Baseline | Optimized | Difference | Result |
|---|---:|---:|---:|---|
| Side panel initialization | 183.93 ms | 147.05 ms | -36.88 ms (-20.0%) | Improved |
| Content connection | 14.51 ms | 11.44 ms | -3.07 ms (-21.2%) | Improved |
| Composer/capability discovery | 9.97 ms | 8.30 ms | -1.67 ms (-16.8%) | Improved |
| 100 KB verified transfer | 19.16 ms | 17.22 ms | -1.94 ms (-10.1%) | Improved |
| 1 MB verified transfer | 107.66 ms | 76.35 ms | -31.31 ms (-29.1%) | Improved |
| 5 MB verified transfer | 417.05 ms | 317.08 ms | -99.97 ms (-24.0%) | Improved |
| 10 MB verified transfer | 912.17 ms | 760.42 ms | -151.74 ms (-16.6%) | Improved |
| 20 MB verified transfer | 1,605.74 ms | 1,614.78 ms | +9.04 ms (+0.6%) | No meaningful change |

These are single-run controlled measurements, not a statistically stable performance claim. A later repeat varied by hundreds of milliseconds, especially for startup and 20 MB transfer. The report therefore treats the source-level memory reductions as verified, while treating small timing changes as directional only.

### Large-collection results

The isolated collection fixture seeds one collection, one 1 KB synthetic attachment and one synthetic text item per row, then measures panel reload until the final item renders. These are post-optimization measurements; no pre-change collection run was captured, so no before/after improvement is claimed.

| Synthetic items/attachments | Load time | Panel heap before → after |
|---:|---:|---:|
| 10 | 186 ms | 4.4 → 7.2 MB |
| 100 | 341 ms | 4.7 → 11.5 MB |
| 500 | 670 ms | 5.7 → 23.2 MB |
| 1,000 | 1,499 ms | 6.8 → 37.4 MB |

The benchmark confirms the required collection sizes load successfully in an isolated profile. Rendering 1,000 cards is naturally more expensive because the existing UI renders the complete list; virtualization was not introduced because it would change interaction behavior and layout semantics.

### Memory signal and unavailable metrics

`performance.memory.usedJSHeapSize` was available in the controlled Chromium run. The transfer fixture measured approximately 1.8 MB before and 144 MB after five retained file selections both before and after the change. This is not evidence of a ClipRelay leak: the fixture intentionally keeps the selected files in the destination `FileList`, browser heap collection is nondeterministic, and the metric is page-level rather than an isolated extension heap. The result is documented as a follow-up investigation, not an optimization success.

Idle CPU, exact DOM query counts, MutationObserver callback counts, per-phase attachment reconstruction/dispatch/ack timings, and browser-wide retained-heap ownership were not measured without intrusive instrumentation or browser tracing. They are not fabricated here. Transfer timings are end-to-end through verified fixture acknowledgement.

## Detailed findings

### P-001 — Blob-bearing attachment records retained in side-panel state

Priority: High for large local collections; fixed.  
Source: `database/item.repository.ts:listItems`, `types/models.ts:AttachmentMetadata`, `stores/app.store.ts`.  
Evidence: the prior implementation used `db.attachments.where(...).toArray()` and placed full records, including `blob`, into `ItemWithAttachments`; `ItemCard` only reads metadata and separately calls `getAttachment()` for an image preview or download.  
Impact: selected collections could retain all attachment bytes in React/Zustand state, duplicating memory that the transfer path later loaded independently.  
Remediation: cursor iteration now strips `blob` before returning item attachments. The persisted `Attachment` record and schema are unchanged; only the in-memory UI type is metadata-only.  
Regression: the 10/100/500/1,000-item browser benchmark renders synthetic attachment metadata, while the existing transfer tests still load original bytes from Dexie for transfer.  
Status: verified by compilation, 66 unit tests, browser benchmarks and build.

### P-002 — Statistics scans materialized all attachment Blobs

Priority: Medium; fixed.  
Sources: `database/collection.repository.ts:listCollections`, `database/attachment.repository.ts:getStorageUsage`.  
Evidence: both paths previously called `attachments.toArray()` even though they only needed `itemId`, `size` and counts. The side panel called both paths during initialization.  
Remediation: both paths now use Dexie cursor iteration and retain only counters/maps. `duplicateCollection()` now batches source attachment retrieval before its transaction instead of querying once per source item.  
Status: verified by the isolated large-collection benchmark and unchanged storage/collection functionality tests/build.

### P-003 — Duplicate selected-item refresh

Priority: Medium; fixed.  
Source: `entrypoints/sidepanel/App.tsx:refreshCollections`.  
Evidence: refresh set the selected collection and also loaded its items immediately; the `selectedCollectionId` effect then loaded the same collection again when the ID changed.  
Remediation: refresh loads inline only when the selection remains unchanged; selection changes use the existing effect once. No visual behavior or state schema changed.  
Status: verified by side-panel benchmark and regression suite.

### P-004 — Repeated full discovery-root traversal

Priority: Medium; fixed.  
Sources: `adapters/composer-resolver.ts:collectCandidates`, `adapters/capability-engine.ts:detectDestinationCapabilities`, `waitForDynamicFileInput` and resolver helpers.  
Evidence: each helper independently traversed the document, open shadow roots and permitted same-origin iframe documents. Generic candidate collection traversed twice, and capability detection traversed again for file inputs, controls and drop zones.  
Remediation: one root snapshot is reused within each synchronous capability pass. Dynamic upload discovery keeps a bounded observer but coalesces mutation scans to one microtask per mutation burst and disconnects on settlement. New roots are still rescanned when mutations occur.  
Status: verified by existing composer/capability tests, the controlled discovery benchmark and build.

### P-005 — Transfer working set retained encoded and Blob forms together

Priority: Medium; partially reduced.  
Source: `services/transfer.service.ts:transferCollectionToActiveTab`.  
Evidence: the transfer path must create base64 strings for the current Chrome messaging contract, but it previously retained the full Blob-bearing attachment array and a Blob-bearing metadata map until the message was dispatched.  
Remediation: metadata and payload maps are now separate, and each Blob-bearing array slot is cleared after encoding. The base64 payload must remain until `tabs.sendMessage` completes. No unverified transferable-ArrayBuffer assumption was introduced.  
Status: verified for byte-preserving 100 KB–20 MB transfers and multiple attachments in the controlled fixture. The 20 MB timing was unchanged, so this is a memory-lifetime improvement rather than a claimed throughput improvement.

### P-006 — Destination-held file data after transfer

Priority: Informational; not changed.  
Evidence: the destination fixture’s `FileList` intentionally retains selected files, and page heap remained high after sequential transfers.  
Assessment: ClipRelay cannot revoke or delete a `File` once a destination has accepted it into its own composer. The extension must preserve the file until the destination processes it. No unsafe cleanup or retry behavior was introduced. Follow-up profiling would require browser heap snapshots and destination-specific lifecycle cooperation.

## Resource lifecycle assessment

- Binary data is loaded from IndexedDB for explicit transfer, image preview, download or duplication. UI collection state now carries metadata only.
- Transfer still uses base64 because the existing `chrome.tabs.sendMessage` payload contract and runtime validation require serialized bounded data. ArrayBuffer transferability was not assumed or introduced.
- Remote asset capture continues to use the bounded streaming reader, 20 MB limit and 15-second timeout. No limit was increased.
- Preview and download object URLs are revoked by existing cleanup paths in `components/items/ItemCard.tsx` and `utils/shared.ts`.
- Dynamic file-input observers disconnect on success or timeout; callback scans are coalesced. Existing acknowledgement polling remains bounded and was not shortened.
- Connection recovery timers clear on settlement; the background connection map removes entries in `finally`.
- Transfer and attachment operation ledgers remain bounded at 64 entries and continue to block duplicate logical operations.
- React storage/tab listeners are removed on side-panel cleanup. No background keep-alive or polling loop was added.

## Security and compatibility regression protection

The optimization does not modify runtime sender authorization, message validation, URL scheme checks, base64 validation, per-file/aggregate limits, bounded remote streaming, same-origin credential handling, trusted storage access, destination identity checks, duplicate attachment prevention or no-submit behavior. No permission, dependency, IndexedDB schema, stored record or UI file was changed by the performance implementation. The prior dependency audit remains clean: `npm audit` and `npm audit --omit=dev` both report zero vulnerabilities.

## Final validation

- `npm run compile` — passed.
- `npm run test -- --run` — passed: 18 test files, 66 tests.
- `npm run test:e2e` — passed: 3 tests, including the existing Chromium regression and the two controlled performance benchmarks. The final run verified 100 KB, 1 MB, 5 MB, 10 MB, 20 MB, and three 1 MB attachments, plus 10/100/500/1,000-item collections.
- `npm run build` — passed. Current output: 649.66 kB total; content script 51.88 kB; manifest 699 B.
- `npm audit` — passed: 0 vulnerabilities.
- `npm audit --omit=dev` — passed: 0 vulnerabilities.
- `git diff --check` — passed; only expected Windows LF/CRLF conversion warnings were emitted.

## Remaining limitations and release recommendation

Live ChatGPT, Claude, Gemini, Google Search, Google AI Studio, Lovable, Emergent and other destination performance were not measured. Browser pages can retain accepted files, file-picker trusted gestures remain browser-controlled, cross-origin frames remain restricted, and exact heap ownership requires Chrome DevTools tracing. Large collections still render all cards because changing that behavior would alter the existing UI interaction model.

Recommendation: **CONDITIONAL**. The measured source-level reductions and controlled benchmarks are suitable for release review, but the release remains conditional on the existing privacy-policy publication, Chrome Web Store disclosures and live destination regression testing requirements.
