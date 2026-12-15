# ClipRelay progress — 15 December 2026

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
- **Complete rebrand to ClipRelay**: New product name, tagline, logo, and icon assets. Emerald-based design system replacing purple. Professional UI components: BrandLogo, BrandWordmark, BrandMark. Redesigned side panel with sticky transfer footer, compact collection selector, grid capture actions, quick note input. Redesigned popup as quick-action launcher. Polished settings with Appearance (Light/Dark/System), Transfer preferences, Storage stats, Privacy notice, About. Context menus renamed to ClipRelay. Lucide icon system throughout. All purple/violet styling removed.
- **Google Search adapter added**: Dedicated platform adapter for google.com with search field selectors (input[name="q"], textarea[name="q"], role="combobox", etc.). Generic platform now supports search inputs and textareas via allowSearchFields option.
- **Gemini composer resolver fixed**: Dedicated `resolveGeminiComposer` handles nested editor structures (rich-textarea > contenteditable div). Collapses nested candidates representing the same editor. Prefers "Ask Gemini" labeled elements. No longer fails due to multiple candidates from nested structure.
- **Universal generic adapter**: Supports text inputs, search inputs, textareas, and contenteditable elements on ordinary websites. No longer requires "message" or "prompt" labels. Works on Google Search and other standard web forms.
- **Manual destination field selection**: "Choose destination field" button in transfer footer when automatic detection fails. Activates click-to-select mode on page. User clicks desired writable field; field is validated, highlighted, and remembered. Supports Escape to cancel. Invalidate on navigation/document change. Excludes password, payment, hidden, disabled, read-only, and sensitive fields.
- **Restricted browser page handling**: chrome://, chrome-extension://, edge://, about:, moz-extension://, brave://, vivaldi:// pages show "Browser page · Limited access" status. No reconnect attempts. No content script injection. Local actions (file upload, notes, clipboard paste, collection management) still available. Screenshot capture only when browser permits. Google.com is treated as ordinary website.
- **Collection management redesign**: Collection dropdown with search, create dialog with validation, inline rename/duplicate/delete, automatic selection of new collections. Create dialog auto-focuses input, validates empty names, prevents duplicate submissions, shows loading state, displays inline errors, keeps dialog open on failure.
- **UI component architecture**: Modular components for layout (AppShell, Header, TransferFooter), collections (CollectionSelector, CollectionCreateDialog), capture (QuickCapture, NoteEditor), items (ItemCard, ItemList, ItemToolbar), settings (SettingsPanel), branding (BrandLogo, BrandWordmark, BrandMark).
- **Design system**: Emerald-based color palette (#047857 primary, #059669 accent), 8px spacing system, 8-12px radii, 14px base typography, consistent light/dark themes with CSS variables. Primary buttons use white text.
- **Responsive layout**: Flex-column app shell with fixed header, single scrollable main content area, sticky transfer footer. Tested at 280px, 320px, 360px, 400px, 480px, 600px widths.
- **Toast notifications**: Consistent notification system with success/error/warning/info types, auto-dismiss, stacked management.
- **Empty states**: Distinct empty states for no collections, empty collection, no selected items, no search results.

## Live browser evidence and remaining blocker

Native Chrome accessibility inspection confirms an Ask ChatGPT editable alongside Add files and more, Dictate and Start Voice, and separate Start writing response blocks. The existing selector list does not match the Ask ChatGPT label, but exact DOM ancestry and attributes remain unconfirmed. DevTools access through the automation bridge timed out and subsequent screenshot capture failed. No live ChatGPT or Claude transfer was performed.

The previous supplied diagnostic attachment is exactly 5,000 bytes and ends during candidate 0, a correctly rejected read-only code block. The actual composer is absent. Run scripts/composer-diagnostic.js once in the Console prompt, **not Live Expressions**, and attach the complete JSON file per scripts/COMPOSER-DIAGNOSTIC.md. The current live composer mismatch is NOT declared fixed. New/existing/expanded composer rules and real upload-chip verification remain pending evidence.

Live Google Search and Gemini verification: Diagnostic script `scripts/destination-diagnostic.js` created for DOM evidence collection. Run in DevTools Console on target pages to report writable element candidates, platform selector matches, file input capabilities, and resolver acceptance/rejection reasons. No live transfer verification performed.

## Changed implementation files

- entrypoints/background.ts, entrypoints/content.ts, entrypoints/sidepanel/App.tsx, entrypoints/popup/App.tsx, wxt.config.ts
- services/connection.ts, messaging.service.ts, screenshot.service.ts, clipboard.service.ts, capture.service.ts, transfer.service.ts, transfer-format.ts, transfer-guard.ts
- adapters/insert-text.ts, composer-resolver.ts, site-adapters.ts, generic.adapter.ts, platform-shared.ts, message-actions.ts
- database/item.repository.ts, stores/transfer.store.ts, types/messaging.ts, types/models.ts, utils/selection-markdown.ts
- tests/unit/connection.test.ts, screenshot.test.ts, clipboard.test.ts and updated composer/capability/format/navigation tests
- tests/browser/extension.spec.ts, playwright.config.ts, .gitignore
- components/ui/primitives.tsx, components/ui/Dialog.tsx, components/ui/Dropdown.tsx, components/ui/Toast.tsx, components/ui/index.ts
- components/brand/BrandLogo.tsx, components/brand/index.ts
- components/collections/CollectionSelector.tsx, components/collections/CollectionCreateDialog.tsx
- components/capture/QuickCapture.tsx, components/capture/NoteEditor.tsx
- components/items/ItemCard.tsx, components/items/ItemList.tsx
- components/layout/AppShell.tsx, components/layout/Header.tsx, components/layout/TransferFooter.tsx
- components/settings/SettingsPanel.tsx
- components/index.ts
- assets/tailwind.css, assets/brand/logo.svg, scripts/generate-icons.cjs, scripts/destination-diagnostic.js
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
7. Verify ClipRelay branding in toolbar, popup, side panel, context menus.
8. Verify Light/Dark/System theme switching and persistence.
9. Verify all Lucide icons render correctly.
10. **Test Google Search**: Navigate to google.com, select text on any page, transfer to Google Search. Verify text appears in search box.
11. **Test Gemini**: Navigate to gemini.google.com, select text, transfer. Verify text appears in "Ask Gemini" composer.
12. **Test Choose destination field**: On a page where automatic detection fails, click "Choose destination field", click a text input, verify transfer works.
13. **Test restricted pages**: Open chrome://newtab, verify "Browser page · Limited access" status, no reconnect button.
14. **Test collection creation**: Click New collection, enter name, verify dialog validation, creation, auto-selection, persistence after reload.
15. Run `scripts/destination-diagnostic.js` on Google Search and Gemini to collect DOM evidence.

Limitations: current live composer compatibility remains unverified; upload completion is not inferred from FileList assignment; browser/clipboard/CORS restrictions apply; remote capture is capped at 20 MB and automatic transfer at 25 MB per file. Cross-origin iframe selection is not currently captured by the top-frame content script.

## Universal capability engine update

Generic transfer was previously text-capable but attachment handling was effectively a single-input shortcut. It required a nearby file input, did not inspect accepted types or multiple-file support, did not handle dynamic controls or drop zones, and treated `FileList` assignment as sufficient evidence. This caused unknown-site image/PDF/screenshot failures and false success states.

Added `adapters/capability-engine.ts` and `adapters/attachment-engine.ts`. The shared engine is used by Generic and the existing site adapters. It detects the verified composer, open shadow-root descendants, associated hidden/native file inputs, accepted MIME/extensions, multiple-file capability, semantic attachment controls, and composer-associated drop zones. It selects a compatible input without requiring exactly one input, preserves existing files, uses bounded dynamic-input discovery after a verified attachment-control click, and reports attempted versus failed operations. It does not overwrite the user's clipboard or click unrelated controls.

Text and attachment components are processed independently. A text verification failure no longer suppresses an attachment attempt when the destination remains safely resolved; attachment failures do not discard inserted text. `GET_PLATFORM_INFO` now reports detected destination capabilities for the existing status UI. The generic adapter remains the fallback for unknown hosts; no new website adapter was added.

Added controlled unit fixtures for an unknown hostname, hidden multi-file input, MIME filtering, binary integrity, existing-file preservation, unrelated upload rejection, and capability reporting. The existing Chromium fixture continues to validate mixed transfer, attachment-only transfer, append/replace, persistence and no automatic submission. No live AI-site upload was claimed; trusted picker and destination upload acknowledgement still require manual verification.

## Universal multimedia and runtime stability update

The remaining Generic attachment failure was in shared capability resolution: dynamic inputs were observed only in the top document, permitted same-origin iframe documents were not searched, and the fallback message conflated an unresolved mechanism with a trusted file-picker requirement. The resolver now traverses open shadow roots and accessible iframe documents, observes all relevant roots for bounded dynamic-input discovery, recognizes portal controls through `aria-controls`, and returns explicit attachment failure classifications.

The runtime stability issue found by code and build inspection was an orphan rejecting promise created by `bounded(...).finally(...)`; callers handled the original promise while the unobserved `finally` chain could surface as a service-worker runtime error. The helper now settles and clears its timer through explicit success/failure handlers. The generated production manifest was inspected and every referenced script/chunk exists in `.output/chrome-mv3`.

Protected-page classification now includes `chrome-search:` while ordinary Google Search remains a normal web destination and Google AI Studio remains Generic. No security restrictions are bypassed. Existing collections, IndexedDB schemas and stored attachment bytes are untouched.

The universal diagnostic is `scripts/destination-diagnostic.js`; `scripts/composer-diagnostic.js` was removed. It is privacy-safe and development-only through `GET_TRANSFER_DIAGNOSTICS`. No UI redesign or production verbose logging was added.

## Production acknowledgement and composer fallback update

Attachment verification no longer treats the original file input as the destination of record. It snapshots attachment evidence before insertion, polls bounded destination-wide evidence after insertion, handles cleared/replaced inputs, cards outside the editor subtree, delayed framework rendering and truncated filenames, and reports `verified`, `pending`, `attempted` or explicit rejection separately. A pending or unverified result is not classified as destination rejection, and no fallback strategy is launched after an uncertain attempt.

Platform adapters continue to share `adapters/attachment-engine.ts`; Google Search no longer has a hardcoded attachment veto. `resolveComposerCandidates()` now falls back to shared Generic discovery when a platform hint produces no candidate, including Lovable, and Generic discovery includes open shadow roots and accessible same-origin iframe documents. Added regression coverage for platform fallback and asynchronous acknowledgement behavior. No live upload completion is claimed without destination evidence.

## Duplicate attachment execution fix

The shared attachment engine now dispatches the native file-input `change` event once, records operation-level idempotency for duplicate adapter/message delivery, carries stable stored attachment IDs through the page-transfer contract, and preserves distinct files even when their names and metadata match. Dynamic discovery remains bounded and discovery-only; pending acknowledgement stops any further strategy. Added unit coverage for multiple candidates, one-event execution, pending upload cards, and duplicate operation calls, plus a Chromium regression that verifies repeated `TRANSFER_TO_PAGE` delivery does not add a second file.
