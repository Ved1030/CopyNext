# ClipRelay Security and Privacy Audit

Audit date: 2026-12-16  
Audited revision: `f6a443f` (`All is working`) plus the uncommitted security changes listed below.  
Scope: source repository, generated `.output/chrome-mv3` bundle, runtime message paths, local storage, capture/transfer flows, dependency manifest, tests and production build.

## Executive summary

ClipRelay is a local-first Manifest V3 extension. Its sensitive assets are captured webpage content, clipboard content, screenshots, original files, collection metadata and destination URLs. The repository contains no configured backend, analytics SDK, telemetry endpoint, account system or embedded service credential. User-selected content is stored in local Dexie/IndexedDB and is disclosed to a destination website only when the user explicitly transfers it.

The audit found and fixed five concrete issues:

1. Privileged background runtime messages were not explicitly restricted to ClipRelay extension pages and were not runtime-validated.
2. Content-script runtime payloads relied primarily on TypeScript types and had no runtime size/type validation.
3. Original-asset capture used `credentials: "include"`, which could send page cookies on a cross-origin asset request initiated by a context-menu action.
4. The manifest repeated site-specific host permissions already covered by `<all_urls>`.
5. Remote asset capture could allocate a response larger than the 20 MB policy before checking `blob.size` when the server omitted `Content-Length`.

The fixes are narrow: `services/runtime-validation.ts` validates bounded asset and transfer messages; `entrypoints/background.ts` authorizes extension-page senders, validates tab IDs and requests trusted storage access; `entrypoints/content.ts` authorizes same-extension senders and uses same-origin credentials; `wxt.config.ts` removes redundant host entries. No UI, CSS, branding, collection records, IndexedDB schema or stored file was changed.

Release recommendation: **CONDITIONAL — REMEDIATION REQUIRED**. No confirmed Critical or High vulnerability remains in the audited code paths and the dependency audit is clean, but live third-party integrations were not tested and Web Store submission still requires human review of the privacy-policy URL, listing disclosures and permission justifications.

## Findings summary

| ID | Severity | Status | Finding |
|---|---|---|---|
| F-001 | Medium | Fixed | Privileged background message handler lacked explicit sender authorization and runtime tab validation. |
| F-002 | Medium | Fixed | Cross-origin original-asset fetch could include page credentials. |
| F-003 | Low | Fixed with fallback | Local Chrome storage access was not explicitly restricted to trusted contexts. Older browsers may lack the API. |
| F-004 | Low | Fixed | Redundant site host permissions increased manifest noise without adding capability. |
| F-005 | Low | Fixed | Response-body size was checked after `response.blob()` and could cause avoidable memory pressure. |
| R-001 | Informational | Remaining | `<all_urls>` is broad but required by universal capture/transfer behavior; it needs clear Web Store disclosure. |
| R-002 | Informational | Remaining | IndexedDB and `chrome.storage.local` are not application-encrypted at rest. |
| R-003 | Informational | Verified | Dependency audits completed with registry access after removing the unused vulnerable development-only optional-peer chain. |
| R-004 | Informational | Remaining | Live Lovable, Claude, Gemini, Google Search, Google AI Studio and Emergent security/regression testing was not performed in this audit. |
| R-005 | Informational | Remaining | A selected destination website can read transferred text/files and may upload them immediately; ClipRelay cannot protect data after intentional transfer. |

## Detailed findings

### F-001 — Runtime message authorization and payload validation

Severity: Medium; fixed and regression-tested.  
Affected files: `entrypoints/background.ts:88`, `entrypoints/content.ts:387`, `services/runtime-validation.ts:36`.

Evidence: background messages were accepted based on a TypeScript `RuntimeMessage` annotation and message type list. Content messages were cast to `any` and trusted fields such as URLs, transfer text and base64 attachments. The old code did not have a common runtime validator or an explicit same-extension sender check.

Impact and prerequisites: an unexpected extension-context sender or future message path could invoke privileged tab/connection behavior or cause oversized/malformed data to enter capture/transfer code. The existing repository had no `onMessageExternal` handler or page-world bridge, so this was not demonstrated as a direct arbitrary-webpage exploit; it was a meaningful confused-deputy and robustness weakness.

Remediation: `isExtensionPageSender()` now requires the installed extension ID and an extension URL for background privileged requests. Content messages require the installed extension ID. `validateContentMessage()` rejects unknown messages, unsafe asset URLs, invalid base64, malformed attachments, oversized text and oversized attachment batches. Background `ENSURE_CONNECTION` requires a positive integer tab ID.

Regression: `tests/unit/runtime-validation.test.ts` covers unknown messages, `javascript:` URLs, malformed base64, oversized text and sender identity. The Chromium test passes after rebuilding.

### F-002 — Cross-origin credentials on asset capture

Severity: Medium; fixed.  
Affected file: `entrypoints/content.ts:80`.

Evidence: original image/file capture fetched a user-selected URL with `credentials: "include"`. The feature is explicitly user initiated, but a cross-origin request could unnecessarily include cookies supported by the browser’s credential policy.

Impact and prerequisites: a user would need to invoke capture on a cross-origin resource. The resource server could receive applicable browser credentials. This is a privacy exposure, not an extension backend exfiltration path.

Remediation: the request now uses `credentials: "same-origin"`, preserving same-origin authenticated asset capture while preventing automatic cross-origin credential forwarding. CORS, authentication failures and HTML-response rejection remain handled as before.

Verification: source inspection, build inspection and the existing original-byte tests passed. A live authenticated resource was not accessed.

### F-003 — Storage context exposure

Severity: Low; fixed where supported, with a documented browser fallback.  
Affected files: `entrypoints/background.ts:39`, `database/db.ts:4`.

Evidence: sensitive handoff values and preferences use `chrome.storage.local`; collections and binary data use local Dexie/IndexedDB. The extension did not explicitly call Chrome’s storage access-level API.

Remediation: the background worker calls `storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })` when the browser exposes it. The call is best-effort for older browsers and does not alter stored data or schemas.

Limitation: this is not encryption at rest. A user or software with access to the browser profile can access browser-managed extension storage.

### F-004 — Redundant host permissions

Severity: Low; fixed.  
Affected file: `wxt.config.ts:13`.

Evidence: the source and generated manifest requested `<all_urls>` plus explicit ChatGPT, Claude, Gemini and DeepSeek patterns. Those patterns add no effective coverage beyond `<all_urls>`.

Remediation: the generated manifest now has only `host_permissions: ["<all_urls>"]`. The broad permission remains because the product’s declared universal selection, original-asset capture and destination-transfer features run on arbitrary user-selected webpages.

## Threat model and trust boundaries

Sensitive assets:

- selected webpage text/HTML-derived Markdown, screenshots and original image/file bytes;
- clipboard text, HTML, images and browser-exposed files;
- collection/item names, source URLs/titles, MIME types, filenames and local preferences;
- destination origin, composer state and transfer results.

Threat sources:

- malicious webpage DOM and scripts;
- malicious destination forms, decoy inputs and untrusted iframes;
- malformed runtime payloads, filenames, URLs and base64 data;
- stale tabs, navigation races, duplicate messages and repeated transfer requests;
- compromised or vulnerable dependencies;
- other extensions or unexpected extension contexts.

Boundaries:

1. Webpage/page world → isolated content script: DOM is untrusted; content code reads selected structures and writes only after explicit actions.
2. Content script ↔ extension background/extension pages: runtime messages are now sender-checked and bounded at the content/background boundary.
3. Background/side panel/popup → Dexie and `chrome.storage.local`: data is local to the browser profile; storage is not encrypted.
4. Background → active tab: tab ID, URL/origin and path guards protect transfer destination selection; content code rechecks page state.
5. Browser clipboard and visible-tab capture: accessed only from explicit user-facing actions.
6. Destination website: intentionally transferred data leaves ClipRelay’s local control and can be read/uploaded by that destination.

## Permission inventory

| Permission | Actual use | Necessity and implication |
|---|---|---|
| `storage` | theme, selected collection, pending capture/error handoff; trusted storage access level | Required for local preferences and capture handoff. Sensitive values are local, not sync. |
| `contextMenus` | selection, image and link capture in `entrypoints/background.ts` | Required for explicit right-click capture. |
| `activeTab` | supports user-invoked active-tab operations, especially screenshot/browser permission behavior | Kept for user-gesture active-tab compatibility; no background crawling. |
| `scripting` | one bounded content-script recovery in `services/connection.ts:45` | Required for recovery when a permitted page lacks the listener. It is not used for arbitrary page-world code. |
| `sidePanel` | opens the ClipRelay side panel | Required interface feature. |
| `tabs` | active-tab query, URL/title checks, tab messaging and `captureVisibleTab` | Required to select and revalidate the user’s destination and screenshot tab. |
| `<all_urls>` host permission | document-idle content script, explicit selection/original-asset capture and universal transfer | Broad and release-sensitive, but required for the declared universal feature. Site-specific duplicate patterns were removed. |

Not present: `clipboardRead`, `clipboardWrite`, `unlimitedStorage`, `downloads`, `debugger`, `webRequest`, `cookies`, `nativeMessaging`, optional permissions, `externally_connectable`, `web_accessible_resources` and explicit remote code configuration.

Content script configuration is `<all_urls>`, `document_idle`, with no manifest `all_frames`; bounded recovery may inject the packaged content script into all frames. Cross-origin frame DOM is not traversed. The generated MV3 manifest has no explicit CSP override; packaged MV3 execution remains local and no source maps are included.

## Data-flow inventory

- Selection: an explicit panel/context-menu action requests the current selection; only the selected range/field selection is serialized.
- Clipboard: `navigator.clipboard.read()`/`readText()` is called by the side panel’s explicit Paste action. The note editor’s paste handler uses the event payload. There is no polling or background clipboard monitor.
- Screenshot: `tabs.captureVisibleTab()` is called by the explicit screenshot action, then the active tab ID and URL are rechecked before local save.
- Original asset: an explicit context-menu image/link action asks the content script to fetch the selected URL. The request is bounded to 20 MB/15 seconds, uses same-origin credentials only, rejects HTML for file capture and stores bytes locally.
- Local storage: collection/item metadata and binary blobs are in Dexie/IndexedDB database `copynext`; temporary handoff/preferences are in `chrome.storage.local`. No `storage.sync` use exists. Storage is not application-encrypted.
- Transfer: the background reads only selected item IDs, reconstructs files, sends a bounded transfer message to the intended frame, and the content script inserts text/files through the shared adapter. Text is not auto-submitted. Duplicate operation and attachment identity protections remain in the transfer engine.
- Deletion: collection/item/attachment deletion uses Dexie read-write transactions and removes associated attachment records. `clearAllData()` clears all three tables. Browser-managed storage remnants cannot be guaranteed to be forensically erased.
- Network: repository search found no backend, analytics, telemetry, WebSocket, beacon, remote SDK or dynamic remote import. The only extension fetch is the explicit user-selected asset request. Destination websites may make their own upload/network requests after the user transfers data; that is outside ClipRelay’s local storage boundary.

## Injection and file-handling assessment

React renders captured content, collection names, URLs and filenames as text nodes/attributes. No `dangerouslySetInnerHTML`, `document.write`, `eval`, `new Function` or executable page-world bridge was found. `innerHTML` is read only to convert a selected table to Markdown; Turndown removes script/style/noscript elements, and the result is not rendered as HTML by ClipRelay. Object URLs for image previews and downloads are revoked in cleanup paths.

Files are treated as opaque blobs. File size limits are 20 MB for remote capture and 25 MB per automatic transfer. Filenames are sanitized for unsafe path/control characters before captured-asset storage; React escapes display. No PDF/SVG/HTML parser or malware scanner is used, and ClipRelay makes no antivirus claim. The destination receives a `File` only after explicit transfer.

## Dependency and supply-chain audit

Direct dependencies are listed in `package.json` and resolved by `package-lock.json`; no Git, URL or remote executable dependency was found in the manifest. The production bundle contains packaged JavaScript/CSS/assets only and no source maps, test files, user files or private credentials.

The initial network-enabled audit reported eight moderate advisories in a development-only optional peer chain:

- Before: direct `web-ext: ^10.5.0`, resolved as `web-ext@10.10.0`.
- Chain: `web-ext@10.10.0` → `addons-linter@10.17.0` → `cheerio@1.2.0` → `cheerio-select@2.1.0` → `css-select@5.2.2` → `css-what@6.2.2`.
- The same `web-ext` package also brought `multimatch@8.0.0` → `minimatch@10.2.6`.
- Advisories: `GHSA-4x64-245j-54h4`, `GHSA-2xp8-p559-r942`, `GHSA-9j36-46c5-8qff`, `GHSA-g3hv-75wg-m249` and `GHSA-c859-jr93-m5j4`.

`npm audit fix --dry-run` showed that npm’s advertised non-force fix was available, but `npm audit fix` did not change the tree because the issue was pinned behind WXT’s optional peer. The smallest compatible remediation was to remove the unused direct `web-ext` development dependency and regenerate the lockfile from a clean tree. No application dependency, production dependency or `npm audit --force` override was used. `@types/node@26.6.12` was added as an explicit development dependency because the existing TypeScript configuration and browser tests directly use `node:path` and `process`; it was previously received transitively.

After remediation, `npm ls` contains no `web-ext`, `addons-linter`, `cheerio`, `cheerio-select`, `multimatch` or vulnerable `minimatch` path. The remaining WXT parser path is `wxt@0.21.5` → `linkedom@0.18.15` → `css-select@7.0.0` → `css-what@8.1.0`, outside the reported vulnerable ranges. A clean `npm ci` completed successfully from the committed lockfile.

Final dependency verification with registry access:

- `npm audit` — passed; **0 vulnerabilities**.
- `npm audit --omit=dev` — passed; **0 vulnerabilities**.
- No High or Critical advisories remain.
- Production reachability: the removed chain was development-only and is absent from `.output/chrome-mv3`; application runtime dependencies were unchanged.

## Chrome Web Store readiness

The current Chrome guidance requires accurate disclosure of collection/use/sharing even when data is stored locally, a privacy-policy link, Limited Use compliance, and the narrowest permissions necessary. See the official [Program Policies](https://developer.chrome.com/docs/webstore/program-policies/policies), [Limited Use guidance](https://developer.chrome.com/docs/webstore/program-policies/limited-use), and [disclosure requirements](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements).

ClipRelay has `PRIVACY.md` and README disclosures describing local storage, explicit capture, destination disclosure, no analytics/backend and the permission uses. Before publication, the developer must host an accessible privacy policy and enter its URL in the Chrome Web Store dashboard, ensure the listing and UI prominently describe webpage/clipboard/screenshot/file access, and complete the Limited Use/data-disclosure declarations. This repository audit does not constitute legal or Store approval.

## Regression and verification results

- `npm run compile` — passed.
- `npm run test -- --run` — passed: 18 test files, 66 tests.
- `npm run build` — passed; generated `.output/chrome-mv3` inspected. Manifest is 699 bytes; content script is 51.79 kB; total build output is 649.46 kB.
- `npm run test:e2e` — passed: 1 isolated Chromium extension test. It uses a local intercepted fixture and verifies text/PDF transfer, duplicate delivery protection, attachment-only transfer, FileList preservation, append/replace, no submission and screenshot capture.
- `npm audit` — passed: 0 vulnerabilities.
- `npm audit --omit=dev` — passed: 0 vulnerabilities.
- `npm ci` — passed from the regenerated lockfile.
- `git diff --check` — run after implementation; only normal Git LF/CRLF conversion warnings were observed.
- Security unit coverage — runtime sender identity, unknown/malformed messages, unsafe URL schemes, base64/size bounds and captured HTML script/event removal.

No live third-party site was used for security testing. Therefore the automated results do not prove live Lovable, Claude, Gemini, Google Search, Google AI Studio, Emergent or Generic-site behavior.

## Remaining risks and limitations

- `<all_urls>` exposes the content script to every ordinary webpage because universal user-facing capture/transfer is the product’s purpose. Site access should be explained prominently and reviewed for the narrowest feasible future permission model.
- Browser profile users/admin malware can access local IndexedDB/storage; there is no encryption-at-rest guarantee.
- Cross-origin frames, restricted browser pages, CORS, authenticated resources, trusted file-picker gestures and destination upload policies remain browser limitations.
- A destination website can inspect intentionally transferred content and can upload it before prompt submission.
- Live destination regression and Chrome Web Store approval remain unverified.

## Second-pass release verification — 2026-12-16

### Previous remediation verification

- `services/runtime-validation.ts` now validates message type, sender identity, URL scheme/length, attachment base64 syntax, per-file limits, transfer count and a 50 MB aggregate transfer bound before `File` reconstruction or transfer dispatch.
- `entrypoints/background.ts` requires both the installed extension ID and an extension-page URL for privileged background requests. A positive integer tab ID is required before connection recovery. This prevents an arbitrary content-script sender from using background privileged operations; same-extension content messages remain limited to the extension’s own contexts and are still runtime-validated.
- `entrypoints/content.ts` checks the sender extension ID before handling capture, diagnostics or transfer messages. Its operation ledger returns the existing result for duplicate operation IDs rather than re-dispatching text or attachments.
- `services/connection.ts` keeps one bounded recovery attempt per tab and cleans its in-memory connection map after settlement. It does not automatically retry capture or transfer actions.
- `database/db.ts` retains the existing Dexie v1/v2 schema. `storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })` is attempted on worker startup; browsers without the API use the documented compatibility fallback and do not alter data.
- `wxt.config.ts` and the generated manifest contain only `<all_urls>` rather than redundant site-specific host patterns. No new permission was introduced.

### F-005 — Bounded streaming of remote asset responses

Severity: Low; fixed and tested.  
Affected files: `entrypoints/content.ts:94`, `utils/limited-response.ts:1`.

Evidence: the previous implementation checked `Content-Length` when present, then called `response.blob()` and checked `blob.size`. A response without a trustworthy length header could therefore be fully buffered before rejection.

Remediation: `readBlobWithinLimit()` checks declared length and reads the response body in bounded chunks, cancelling as soon as 20 MB is exceeded. The asset is not converted to base64 after an over-limit response.

Regression: `tests/unit/runtime-validation.test.ts` verifies an oversized stream is rejected and a bounded response is preserved.

### Permission architecture assessment

The universal feature genuinely needs ordinary webpage access: the content script supports user-selected capture and destination detection on unknown sites, and the side panel must communicate with the active destination. `activeTab` alone would provide narrower access but would not preserve context-menu capture, persistent side-panel status/detection and arbitrary-site transfer without an additional user gesture or on-demand permission flow. Optional host permissions would reduce install-time scope but add permission prompts and would change the current universal workflow. Because the product explicitly promises universal capture/transfer, `<all_urls>` remains the least disruptive architecture; it requires prominent Store and privacy disclosure.

Recovery injection uses `allFrames: true` only after a failed PING and only for the intended tab ID. The packaged content script is injected into permitted frames to recover a missing listener; cross-origin DOM discovery remains subject to browser frame access. A future narrower architecture could target only frame 0 for destinations known not to require iframe composers, but that would regress the existing iframe-recovery behavior and was not changed without approval.

### Destination security verification

The controlled fixtures and unit tests cover verified composers, hidden/profile decoy inputs, MIME filtering, password-field exclusion through the composer resolver, dynamic input discovery, open shadow roots, permitted same-origin iframe discovery, drop/paste fallback, operation replay and duplicate attachment delivery. Transfer guards bind the request to the expected tab, origin, path and search string before sending; the content script checks expiry/origin during execution. No automatic prompt submission exists.

No live third-party destination was accessed. Consequently, malicious DOM fixtures provide coverage of resolver behavior, not a claim that every live destination is safe or compatible.

### Storage and cleanup verification

Collection deletion removes child items and attachments in one Dexie read-write transaction. Item deletion removes its attachments and reindexes remaining items. `clearAllData()` clears attachments, items and collections transactionally. Object URLs are revoked on preview cleanup and after downloads. Transfer buffers are reconstructed in memory for the bounded message and are not persisted by the transfer engine. Pending capture handoff is removed by the side panel after it is consumed; last-error handoff is removed during refresh. Browser-managed storage is not claimed to be forensically erased.

### Network and package verification

The E2E fixture now records HTTP(S) requests and observed no unexpected external request during startup, local collection/transfer, synthetic image capture, screenshot capture, duplicate delivery or replacement. The fixture’s local page requests are explicitly excluded; no third-party destination upload exists in that fixture. Static source and bundle scans found no analytics, telemetry, WebSocket, beacon, remote executable, source map, embedded secret, user file or test document. Every generated manifest asset exists.

Dependency verification was completed with registry access; see the dependency and supply-chain audit above. The clean-install check also passed with `npm ci --dry-run` before the final real `npm ci`.

### Second-pass files modified

- `entrypoints/background.ts`
- `entrypoints/content.ts`
- `types/messaging.ts`
- `wxt.config.ts`
- `services/runtime-validation.ts`
- `utils/limited-response.ts`
- `tests/unit/runtime-validation.test.ts`
- `tests/browser/extension.spec.ts`
- `SECURITY_AUDIT.md`

No UI, CSS, layout, branding, collection, stored-file or IndexedDB-schema file was modified.

## Final release decision

**CONDITIONAL — REMEDIATION REQUIRED**

The confirmed code-level findings and dependency advisories in this audit were remediated without UI or storage-schema changes, and automated regression/build validation passes. Release review remains conditional until the privacy policy is hosted and linked, Store disclosures/permission justifications are completed, and live destination testing is performed in a controlled account with synthetic data.


