# CopyNext progress — 14 December 2026

This report supersedes the earlier conversation/message-button direction. The product is selection → local save → checked-item transfer. Existing database schemas and user records were not reset or deleted.

## Confirmed findings and fixes

- The panel and context menus previously sent messages directly to a tab, without a content-script handshake or missing-listener recovery. Platform identification by URL was incorrectly described as a connection. A versioned background-mediated handshake now precedes page actions, with one injection for a missing receiver into all frames, per-tab coalescing and bounded timeouts. Timeouts now allow one recovery injection attempt.
- Content initialization used a window sentinel but did not register listener cleanup with WXT invalidation. The ChatGPT pagehide path deleted the sentinel without removing its runtime listener. New initialization replaces its own listeners and registers cleanup with WXT. It also retires the legacy observer on upgrade. The exact installed-page failure that produced the user's screenshot was not captured, so no narrower live root cause is asserted.
- The optional message-button observer and buttons are removed from runtime, along with page-wide capture menus/handlers and conversation adapter capability. No automatic extraction or conversation scanning remains. Old extraction modules/tests remain as dormant compatibility code; no UI exposes them.
- Context-menu capture previously stopped at a pending card. It now saves directly to the remembered current collection and notifies the panel, retaining the pending card only when no collection exists. Panel opening is initiated in the user gesture, separately from capture success.
- Screenshot was absent in the current source. Git history contains only the initial scaffold, so there is no committed previous implementation to restore. Added explicit visible-tab PNG capture, tab-change checks, timeout, IndexedDB blobs and reuse of existing image preview/download/transfer controls.
- Selection previously depended entirely on the live Selection when a panel request arrived. A lightweight listener now keeps the selected Range/native field offsets in memory across focus changes. Only a capture action serializes it. Formatting conversion preserves headings, lists, code, links and selected tables.
- Clipboard previously read plain text only. Explicit clipboard reads now support HTML/text/images and browser-exposed files; paste events support files/HTML in the note box. No continuous clipboard reads.
- Transfer defaults previously added message roles and separator markup and trimmed text. Defaults now preserve text without roles, source metadata or artificial separators. Legacy attachment display labels are excluded; user captions remain. Oversized files fail visibly instead of disappearing silently.
- Insertion previously used a first-80-character match and a direct textContent fallback that could bypass editor state. Shared insertion now uses native setters or browser insertText, re-resolves the composer and compares full expected text after a render delay, tolerating browser paragraph-spacing differences. There is no direct rich-editor overwrite fallback and no retry.
- Arbitrary score-based candidate tie-breaking is removed; only one writable semantic candidate may resolve. Hidden/inert, search/title/writing and response fields are excluded. ChatGPT selector list expanded with accessibility-inspected "Ask ChatGPT" patterns; no new live ChatGPT selector was invented without evidence.
- **Attachment transfer regression fixed**: `resolveFileInputForComposer` previously required exactly one file input in the semantic container, which failed on ChatGPT/Claude where multiple file inputs exist or the input is outside the container. New implementation uses platform-specific selectors (image/pdf/multiple), searches the semantic container first, then falls back to document-wide search with proximity ranking. Attachment-only transfers now work; mixed text+attachment transfers verified in integration test.
- Attachment insertion stays scoped to the verified composer and preserves existing FileList entries. Results explicitly say attempted, not uploaded. A failed text insertion prevents subsequent attachment attempts; navigation/expiration guards prevent stale mutation. Copy selected text and attachment downloads are available as fallbacks.
- Blob/WebCrypto hashing was awaited inside addItemWithBlobs' IndexedDB transaction. Such external asynchronous work can let the transaction auto-close. Hashing now finishes before the atomic transaction.
- Added manual reconnect button in side panel header for forced content-script recovery when automatic handshake fails.
- **Bulk selection controls added**: Select All, Deselect All, and Delete All buttons in the side panel Items section. Select All selects all items in the current collection; Deselect All clears selection; Delete All removes all items with confirmation, preserving other collections and shared attachments via safe transaction.

## Live browser evidence and remaining blocker

Native Chrome accessibility inspection confirms an Ask ChatGPT editable alongside Add files and more, Dictate and Start Voice, and separate Start writing response blocks. The existing selector list does not match the Ask ChatGPT label, but exact DOM ancestry and attributes remain unconfirmed. DevTools access through the automation bridge timed out and subsequent screenshot capture failed. No live ChatGPT or Claude transfer was performed.

The previous supplied diagnostic attachment is exactly 5,000 bytes and ends during candidate 0, a correctly rejected read-only code block. The actual composer is absent. Run scripts/composer-diagnostic.js once in the Console prompt, **not Live Expressions**, and attach the complete JSON file per scripts/COMPOSER-DIAGNOSTIC.md. The current live composer mismatch is NOT declared fixed. New/existing/expanded composer rules and real upload-chip verification remain pending evidence.

## Changed implementation files

- entrypoints/background.ts, entrypoints/content.ts, entrypoints/sidepanel/App.tsx, wxt.config.ts
- services/connection.ts, messaging.service.ts, screenshot.service.ts, clipboard.service.ts, capture.service.ts, transfer.service.ts, transfer-format.ts, transfer-guard.ts
- adapters/insert-text.ts, composer-resolver.ts, site-adapters.ts, generic.adapter.ts, platform-shared.ts
- database/item.repository.ts, stores/transfer.store.ts, types/messaging.ts, types/models.ts, utils/selection-markdown.ts
- tests/unit/connection.test.ts, screenshot.test.ts, clipboard.test.ts and updated composer/capability/format/navigation tests
- tests/browser/extension.spec.ts, playwright.config.ts, .gitignore
- PLAN.md, README.md, PRIVACY.md, PROGRESS.md and diagnostic instructions

## Verification

The controlled Chromium integration test uses the built MV3 extension in a separate profile and a local intercepted fixture, not a live AI website. It checks content registration, missing-receiver recovery, exact selection, original PNG bytes, text/PDF mixed transfer, image-only transfer, FileList preservation, append/replace, unchanged response editor, no submission, Chrome visible-tab PNG capture, local file save, empty default checkboxes, and persistence across browser restart. Unit tests cover reconnection/recovery bounds (including timeout recovery), screenshots, clipboard HTML/images, byte round trips, checked-item selection, timeouts, metadata exclusion and editor safety.

Final command results are recorded below after the final run.

## Remaining manual acceptance

1. Reload the unpacked build and approve ordinary website access if Chrome requests it. Open the panel on a permitted webpage without refreshing that webpage; confirm the handshake connects.
2. Select text, move focus to the actual side panel, Save selection; repeat with right-click capture. Confirm exactly the selection appears immediately in the selected collection.
3. Capture a screenshot and accessible original image/PDF; preview, download and compare bytes. Test clipboard HTML/images and local multiple files. Restricted/authenticated links must report failure rather than save HTML as a file.
4. On new/existing/expanded ChatGPT and Claude layouts, first obtain DOM evidence, then verify text and real image/PDF attachment chips. Check existing text/attachments and response writing blocks. Do not submit automatically.
5. Verify long streaming conversations remain responsive, navigation during transfer fails safely, failed actions restore controls, and only checked items transfer.
6. Test Select All, Deselect All, and Delete All bulk actions in side panel.

Limitations: current live composer compatibility remains unverified; upload completion is not inferred from FileList assignment; browser/clipboard/CORS restrictions apply; remote capture is capped at 20 MB and automatic transfer at 25 MB per file. Cross-origin iframe selection is not currently captured by the top-frame content script.
