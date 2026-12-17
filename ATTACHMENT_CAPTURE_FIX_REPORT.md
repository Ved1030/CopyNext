# Attachment capture verification

**CONDITIONAL — IMPLEMENTATION VERIFIED, LIVE TEST REQUIRED**

## Findings

WXT's `dev` command serves hot reload over a local WebSocket. An extension built for that server can fail to connect when it is stopped or its port changes. The reported refusal is consistent with this condition. The original server state, port and installed extension identities could not be inspected here.

The new diagnostic build uses `wxt build --mode diagnostic`, which produces a standalone unpacked extension. It has no development server requirement. The production and diagnostic manifests both register the content script at document start and retain the existing permissions.

The retention code previously treated a reused input's latest FileList as authoritative for all attachments. This could evict an earlier file whose card remained visible. The updated code checks card identity and snapshots files before serialization. Chromium reproduced and verified the corrected case. This does not establish where the original file is lost on live ChatGPT.

## Connection and privacy

Connection recovery remains bounded. Invalid or closed tabs and missing responses now produce controlled errors. The trusted background propagates consent and retention settings. Content scripts require both settings before reading files. Storage access restrictions remain unchanged. Diagnostic responses are available in development and the explicit diagnostic build only. Production rejects them.

No database schema, encryption, UI, adapter or permission changes were made in this work. No MAIN-world bridge was added because live evidence was unavailable. Inputs created and used entirely outside observable DOM event paths may remain inaccessible.

## Windows PowerShell

```powershell
Set-Location 'D:\Projects\copynext'
npm run build:diagnostic
```

Load `.output\chrome-mv3-diagnostic` as unpacked in a separate Chrome test profile. Keep the existing installation and data intact. Open ChatGPT in that profile, grant consent and enable temporary retention. For production use `npm run build` and `.output\chrome-mv3`.

For live hot reload instead run `npm run dev` and keep that terminal running. Load the directory printed by WXT and use its reported server port. Avoid mixing the hot-reload and standalone builds.

## One diagnostic command

Open `chrome://extensions` in the test profile, find the diagnostic ClipRelay entry and open its service worker inspector. In that console run the following before and after saving. It finds ChatGPT by origin without relying on window focus. If several ChatGPT tabs exist, close the extra test tabs first or select the intended tab ID in the script.

```js
async function inspectClipRelayCapture() {
  try {
    const tabs = await chrome.tabs.query({url: ["https://chatgpt.com/*", "https://chat.openai.com/*"]});
    if (tabs.length !== 1 || !Number.isInteger(tabs[0]?.id)) {
      console.log("Open exactly one ChatGPT test tab."); return;
    }
    const ping = await chrome.tabs.sendMessage(tabs[0].id, {type: "PING"}, {frameId: 0});
    if (!ping?.ok) { console.log("Receiver not ready. Refresh ChatGPT."); return; }
    const r = await chrome.tabs.sendMessage(tabs[0].id, {type: "GET_TRANSFER_DIAGNOSTICS"}, {frameId: 0});
    console.log({extensionId: chrome.runtime.id, ok: r?.ok, error: r?.error,
      buildMode: r?.diagnostics?.buildMode, receiverReady: r?.diagnostics?.receiverReady,
      retention: r?.diagnostics?.attachmentRetention});
  } catch {
    console.log("No page receiver. Check this extension's site access and refresh ChatGPT.");
  }
}
inspectClipRelayCapture();
```

Run `inspectClipRelayCapture()` again after attaching a non-sensitive PDF and image, then after Save prompt. Check configurationReady, enabled, consentGranted, listenersInitialized, event counts, originalFileObjectCount, filesRetained, cacheCount, evictions and recoveredAttachments. No events despite an upload suggests an unobserved acquisition path. Retained files with zero cache count suggest eviction or composer mismatch. A positive recovered count indicates serialization in the content script, and the collection confirms persistence.

Verify one item, download both files and compare with `Get-FileHash -Algorithm SHA256` on originals and downloads. Check previews and transfer to another composer without submitting. Repeat with no text. Leave the source composer unchanged.

## Validation

Compilation, 93 unit tests, production and diagnostic builds, both npm audits and `git diff --check` passed. The complete Chromium suite finished with 8 passed and 2 skipped. The standalone diagnostic connection and attachment regressions passed. The encrypted test originally launched the headless shell, which did not load the extension. Selecting full Chromium with `channel: 'chromium'` resolved the worker timeout and the encrypted test passed. Live ChatGPT upload, download and transfer were unavailable for verification in this session.

Build the isolated encrypted test artifact with `npx wxt build --mode test` before running the full suite. Its output is `.output\chrome-mv3-test`. The test artifact must never be distributed.

## Files

Changes cover the diagnostic build script, background and content messaging, side-panel preference synchronization, connection and messaging services, attachment retention, message types and Chromium regression tests. Production readiness remains conditional on live verification and resolution of the encrypted-worker test timeout.
