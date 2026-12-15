# ClipRelay Privacy Compliance Review

**Review date:** December 16, 2026
**Scope:** first-use disclosure, consent enforcement, transmission boundaries and Chrome Web Store readiness
**Status:** implementation complete for repository-level controls; publication remains conditional

This is an internal engineering/compliance review. It is not legal advice and is not a claim of Chrome Web Store approval.

## Implemented consent control

ClipRelay now uses `services/privacy-consent.ts` with consent version `1` and the Chrome local-storage key `cliprelay_privacy_consent`. The side panel presents an affirmative first-use disclosure with separate **Agree & Continue** and **Decline** actions. No checkbox is preselected and no consent is inferred from opening the extension.

The disclosure covers local IndexedDB/local-storage handling, selected webpage and clipboard content, screenshots, imported files/images, broad webpage access, explicit destination transfers, destination-controlled upload/processing, the absence of a ClipRelay backend/analytics/telemetry/ads, and the local-storage limitation that data is not application-encrypted at rest. A review/withdraw control is available in Settings. Decline and withdrawal preserve existing collections and items.

Consent is enforced at the following boundaries:

| Boundary | Enforcement | Evidence |
|---|---|---|
| Context-menu capture | Checks current consent before connection, capture or persistence. | `entrypoints/background.ts` — `browser.contextMenus.onClicked`, `deliverCapture` |
| Content-script inspection | Before consent, only the minimal runtime listener and consent-state read exist. Focus/selection tracking, DOM cleanup, capture, diagnostics, destination detection and transfer handlers are inactive. | `entrypoints/content.ts` — `activatePageFeatures`, `deactivatePageFeatures`, listener gate |
| Clipboard/file/screenshot capture | Service functions assert current consent before reading or saving data. | `services/capture.service.ts`, `services/screenshot.service.ts`, `services/messaging.service.ts` |
| Destination detection/connection | Platform detection and content-script connection are rejected until current consent is accepted. | `services/transfer.service.ts`, `entrypoints/background.ts` |
| Transfer | Collection reads, attachment encoding and destination messaging require current consent. | `services/transfer.service.ts`, `services/messaging.service.ts`, `entrypoints/content.ts` |
| Direct runtime calls | Privileged background messages are sender-validated; content messages are consent-gated; service-worker restart re-reads the versioned state. | `services/runtime-validation.ts`, `entrypoints/background.ts`, `entrypoints/content.ts` |

An older or malformed consent record is not accepted. A future consent-version change invalidates the prior acceptance and returns the user to the disclosure. No new permission or storage schema was introduced.

## Transmission review

ClipRelay-controlled transmission is limited to browser extension messaging between its own extension pages, the selected tab and the packaged content script. There is no configured ClipRelay backend, telemetry endpoint, analytics transport, WebSocket, beacon or remote executable code.

The explicit original-asset capture path can request a user-selected `http`, `https`, `blob` or `data` resource from the page context. It preserves same-origin credentials only for same-origin requests and does not automatically forward cross-origin credentials. Browser CORS, CSP, authentication, content security and site-access restrictions remain in force. It does not silently rewrite HTTP to HTTPS.

After an explicit transfer, the destination website controls its own upload, retention and processing. A destination can upload a file immediately after ClipRelay inserts it, even when the user has not submitted a prompt. ClipRelay does not automatically submit prompts or forms.

No HTTP restriction, HTTPS rewrite, destination allowlist, encryption layer or storage migration was implemented in this remediation. Those changes could break existing integrations or alter user expectations and require developer/product/legal approval before implementation. The current HTTP asset behavior must be disclosed and reviewed before publication.

## Encryption-at-rest assessment

IndexedDB attachment blobs and item content are not application-encrypted. Chrome protects extension storage according to the browser profile and operating-system protections, but an actor or software with access to that profile may be able to read it. Application-level encryption would require key-management and recovery decisions and could affect existing collections and migrations.

Recommendation: treat application encryption as a product/security decision, not a silent compliance patch. It is a publication review item if the intended threat model or Store disclosure promises encryption. No encryption was added here.

## Privacy-safe diagnostics

Development diagnostics remain capability-oriented. They may report candidate counts, rejection reasons, capabilities and verification states, but must not report prompt content, clipboard content, credentials, cookies, tokens, private URLs or file bytes. Production diagnostics remain disabled and verbose output is not exposed in the production UI.

## Validation record

Completed in this workspace:

- `npm run compile` — passed.
- `npm run test -- --run` — passed, 19 files / 68 tests.
- `npm run build` — passed; generated `.output/chrome-mv3` inspected.
- Build manifest permissions remain unchanged: `storage`, `contextMenus`, `activeTab`, `scripting`, `sidePanel`, `tabs`, and existing `<all_urls>` access.
- No new runtime dependency or IndexedDB schema was introduced by this remediation.
- Browser tests were added for pre-consent blocking, consent persistence, version invalidation coverage in unit tests, withdrawal, and collection preservation.
- `npm run test:e2e` could not execute in the default environment because the Playwright-managed Chromium binary was absent. Retrying against the installed Chrome executable reached the runner but could not obtain the extension service worker in this headless environment before timeout. Live website regression therefore remains outstanding.

## Publication blockers

- Replace all placeholders in `PRIVACY.md` with the real legal entity, monitored privacy/support contacts, effective date and hosted HTTPS policy URL.
- Publish the policy and enter the same URL in the Chrome Web Store Developer Dashboard.
- Reconcile Store data-use categories, permission justifications, Limited Use declaration, listing copy and the in-product disclosure.
- Complete legal/jurisdiction review and Chrome Web Store certification.
- Run live synthetic-data destination tests in a supported Chrome profile, including ChatGPT, Claude, Gemini, Emergent, Lovable and representative generic destinations.
- Recheck the official Chrome policies immediately before submission.

## Release recommendation

Do not make an unconditional release recommendation yet. The repository-level consent control and privacy documentation are ready for developer/legal review, but publication should remain conditional until the blockers above—including policy publication, Store disclosures and live destination regression testing—are completed.
