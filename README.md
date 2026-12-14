# CopyNext

**Copy anything. Paste anywhere.**

Select content → save locally → check saved items → transfer to a destination.

## Capture and organize

- Save selection from the panel or the right-click menu. Formatting is converted to Markdown; only the selected range is serialized. The selection range stays available when focus moves to the panel.
- Screenshot explicitly captures the visible webpage as PNG bytes, without the side panel.
- Save accessible original images and downloadable files from context menus, or use Add files for local images, PDFs and other files.
- Paste content reads the clipboard only when clicked. Formatted text, browser-exposed images, and files pasted into the note field are supported. Plain text can also be pasted and saved as a note.
- Create, rename, delete, reorder, preview, copy and download collection items. Nothing is selected for transfer by default.
- **Bulk actions**: Select All, Deselect All, Delete All (with confirmation) for saved items in the current collection.

## Transfer

Only checked items transfer, in collection order. Text has no automatic role, URL, filename or screenshot labels. Append preserves existing text; Replace asks for confirmation. Copy selected text and individual attachment downloads provide manual fallbacks.

CopyNext never submits a prompt. A file accepted by a file input is reported as **attempted**, not verified uploaded. The destination may upload immediately. Review the actual composer before sending.

The current live ChatGPT composer mismatch remains under investigation: accessibility inspection found an Ask ChatGPT field and separate Start writing blocks, but full DOM evidence could not be obtained. ChatGPT selector list expanded with "Ask ChatGPT" patterns. This build does not claim live ChatGPT/Claude compatibility. See [diagnostic instructions](scripts/COMPOSER-DIAGNOSTIC.md).

## Connection and access

The panel asks the background worker to perform a versioned content-script handshake across all frames. A missing or timed-out listener triggers one supported reinjection; actual capture/transfer actions are never retried automatically. A manual Reconnect button in the side panel header forces recovery. Restricted browser pages and denied site access produce errors.

The manifest requests all-site access for ordinary webpage selection and explicit visible-tab screenshots. Chrome may require approving site access when updating the unpacked extension. File URLs require Chrome's separate file-access setting. Browser security, CORS, authentication and destination upload limits still apply. Remote capture is limited to 20 MB per file; automatic transfer to 25 MB per file.

## Development

```sh
npm run compile
npm run test
npm run build
npm run test:e2e
git diff --check
```

Load `.output/chrome-mv3` in `chrome://extensions`. Reload the extension after rebuilding; the handshake recovers permitted open pages without a normal webpage reload. Tests use an isolated Chromium profile, not your real collections. Install Playwright Chromium if needed; `COPYNEXT_TEST_CHROMIUM` can point to an existing compatible Chromium executable.

No backend, account, paid API, AI processing, cloud sync, conversation extraction or automatic scrolling. Existing IndexedDB schemas and saved records are preserved. See [PRIVACY.md](PRIVACY.md) and [PROGRESS.md](PROGRESS.md).
