# ClipRelay implementation plan

ClipRelay — Copy anything. Paste anywhere.

## Scope

1. Capture explicitly selected content, a requested visible-tab screenshot, an accessible original image/file, or an explicit clipboard/manual upload.
2. Save original file bytes and selected text locally using existing Dexie/IndexedDB collections.
3. Transfer only checked items, in collection order, without automatic submission.

## Implemented in source

- Versioned panel/background/content handshake; one bounded recovery injection into all frames, serialized per tab, no action retries.
- Lifecycle cleanup; no injected message buttons, conversation observer, page-wide capture action or automatic extraction.
- Selection range retention across focus changes; Markdown formatting including tables.
- Screenshot PNG capture and image/file storage; direct context-menu save to the selected collection.
- Explicit clipboard text/HTML/images and paste-event file support.
- Collection controls, empty default checkbox selection, append/replace and manual copy/download fallbacks.
- Conservative unique-composer resolution with updated ChatGPT/Claude/Gemini selectors, full-text persistence verification, scoped attachment insertion and attempted-upload reporting.
- Existing database schemas retained; attachment hashing occurs before the storage transaction.
- Manual reconnect button in side panel for forced content-script recovery.
- Universal capability-based multimedia transfer: Generic and supported adapters share composer resolution, attachment discovery, binary reconstruction, insertion and verification.
- Dynamic upload discovery across associated containers, open shadow roots and permitted same-origin iframe documents, with MIME/extension filtering and existing-file preservation.
- Runtime stability: bounded connection timeouts no longer create orphan rejecting promise chains; one-shot reinjection remains serialized and transfer actions are not replayed automatically.
- Privacy-safe development diagnostics are integrated through the transfer engine; the former ChatGPT-only diagnostic is removed.
- Platform-specific file input detection for ChatGPT, Claude, Gemini, DeepSeek, Google Search with fallback search.
- Bulk item selection: Select All, Deselect All, Delete All with confirmation.
- Safe bulk deletion preserving other collections and shared attachments.
- Complete rebrand: ClipRelay identity, emerald design system, professional UI components.
- Reusable BrandLogo, BrandWordmark, BrandMark components.
- Redesigned side panel with sticky transfer footer, compact collection dropdown, grid capture actions, collapsible note.
- Redesigned popup as quick-action launcher.
- Polished settings with Appearance, Transfer, Storage, Privacy, About sections.
- Light/Dark/System theme support with persistence.
- Lucide icon system throughout.
- Context menus renamed to ClipRelay.
- Restricted browser page handling (chrome://, edge://, etc.) with limited access state.
- Google Search adapter with dedicated search field detection.
- Gemini composer resolver with nested editor handling and "Ask Gemini" placeholder support.
- Universal generic adapter supporting text inputs, search inputs, textareas, and contenteditable elements.
- Manual destination field selection — "Choose destination field" button activates click-to-select mode on the page.
- Dedicated resolver per platform (ChatGPT, Claude, Gemini, DeepSeek, Google Search, Generic).
- Automatic composer detection for ordinary websites with actionable fallback when ambiguous.
- **Collection management redesign**: Collection dropdown with search, create dialog with validation, inline rename/duplicate/delete, automatic selection of new collections.
- **UI component architecture**: Modular components for layout, collections, capture, items, settings.
- **Design system**: Emerald-based color palette, 8px spacing, consistent radii, typography scale, light/dark themes.
- **Responsive layout**: Flex-column app shell with fixed header, scrollable main content, sticky transfer footer.

## Acceptance still outstanding

- Verify new/existing/expanded ChatGPT, Claude, and Gemini composers, actual destination upload chips, and rich editor state on live sites.
- Verify normal signed-in browser installation/reload, real side-panel focus transitions, restricted-page messaging and long streaming conversations.
- Add live-site acceptance evidence where authenticated sessions and destination acknowledgement are available. Controlled Chromium tests do not establish universal compatibility.

## Excluded

Conversation capture/conversion/previews, role filters, automatic scrolling, summarization, AI agents, paid services, backend, cloud sync, accounts and automatic submission.
