# CopyNext implementation plan

CopyNext — Copy anything. Paste anywhere.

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
- Conservative unique-composer resolution with updated ChatGPT selectors, full-text persistence verification, scoped attachment insertion and attempted-upload reporting.
- Existing database schemas retained; attachment hashing occurs before the storage transaction.
- Manual reconnect button in side panel for forced content-script recovery.
- Platform-specific file input detection for ChatGPT, Claude, Gemini, DeepSeek with fallback search.
- Bulk item selection: Select All, Deselect All, Delete All with confirmation.
- Safe bulk deletion preserving other collections and shared attachments.

## Acceptance still outstanding

- Obtain complete current ChatGPT composer DOM evidence before adding a new matching rule.
- Verify new/existing/expanded ChatGPT and Claude composers, actual destination upload chips, and rich editor state on live sites.
- Verify normal signed-in browser installation/reload, real side-panel focus transitions, restricted-page messaging and long streaming conversations.
- Integration tests on controlled Chromium pages are separate from live-site acceptance. See PROGRESS.md for actual results.

## Excluded

Conversation capture/conversion/previews, role filters, automatic scrolling, summarization, AI agents, paid services, backend, cloud sync, accounts and automatic submission.
