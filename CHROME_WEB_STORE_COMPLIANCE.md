# ClipRelay Chrome Web Store Compliance Preparation

Status: **Documentation prepared; publication and legal review still required.**
Prepared: December 16, 2026
Product: ClipRelay — “Copy anything. Paste anywhere.”

This document is developer-facing preparation for the Chrome Web Store dashboard. It is not legal advice, a Store submission, or a claim of approval.

## Official policy material reviewed

The following official Chrome for Developers pages were reviewed on December 16, 2026:

- [Chrome Web Store Program Policies](https://developer.chrome.com/docs/webstore/program-policies/policies)
- [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
- [Disclosure Requirements](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)
- [Updated Privacy Policy & Secure Handling FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)

The reviewed guidance requires an accurate, current privacy policy for products handling user data; comprehensive disclosure of collection, use and sharing; a privacy-policy link in the Developer Dashboard; prominent disclosure and affirmative informed consent before handling user data; narrowest-necessary permissions; and Limited Use restrictions. Chrome’s FAQ explicitly treats clipping/scraping webpage content and screenshots as handling user data, including when data is processed or stored only locally.

Policies can change. Recheck them immediately before submission.

## Single-purpose description

Recommended Store single-purpose text:

> ClipRelay is a local-first multimedia clipboard for capturing user-selected webpage and clipboard content, organizing it into local collections, and transferring selected text and files to a destination webpage chosen by the user.

This describes one connected purpose: user-directed capture, organization and transfer of selected content. Do not describe ClipRelay as a browsing monitor, cloud-storage service, AI service, download manager or general-purpose toolbar.

## Verified implementation summary

Repository evidence reviewed:

- `wxt.config.ts` and `.output/chrome-mv3/manifest.json` — permissions and host access.
- `entrypoints/background.ts` — context-menu capture, active-tab selection, side-panel opening, local handoff and privileged message authorization.
- `entrypoints/content.ts` — selection/asset capture, destination detection, transfer and same-origin asset fetching.
- `services/clipboard.service.ts` and `services/screenshot.service.ts` — explicit clipboard and visible-tab actions.
- `database/db.ts`, `database/collection.repository.ts`, `database/item.repository.ts` and `database/attachment.repository.ts` — local IndexedDB storage and deletion.
- `services/transfer.service.ts`, `adapters/attachment-engine.ts` and `adapters/capability-engine.ts` — explicit destination transfer, file insertion and acknowledgement.
- `services/runtime-validation.ts`, `SECURITY_AUDIT.md` and `PERFORMANCE_AUDIT.md` — validation, bounds, security and performance review.
- `services/privacy-consent.ts`, `entrypoints/background.ts`, `entrypoints/content.ts`, `entrypoints/sidepanel/App.tsx` and `entrypoints/popup/App.tsx` — versioned first-use consent and boundary enforcement.

Verified repository claims:

- No configured developer backend, account system, cloud synchronization, analytics, telemetry, advertising SDK, WebSocket, beacon, remote SDK or dynamic remote import was found.
- User-selected content is stored locally in IndexedDB; preferences and temporary handoff/error values use Chrome local storage.
- The content script initializes on ordinary webpages and performs structural destination detection. This is website access and must be disclosed; it is not a browsing-history log.
- The extension does not access cookies, browser password stores, authentication tokens or location services through permissions or APIs.
- Explicit transfers send selected content to the destination page. Destination sites may upload or process files immediately after insertion. ClipRelay does not submit prompts or forms automatically.
- Explicit original-asset capture can request the selected `http`, `https`, `blob` or `data` resource. The extension does not provide a developer proxy or server.
- Local IndexedDB is not application-encrypted at rest.
- First-use consent is stored as `cliprelay_privacy_consent` in Chrome local storage with version `1`. An accepted decision is required at context-menu capture, content-script DOM inspection, clipboard/file/screenshot capture, destination connection and transfer boundaries. Decline and withdrawal preserve existing IndexedDB collections.
- Content scripts register only a minimal consent-update listener before consent. Focus/selection tracking, legacy DOM cleanup, destination detection and capture handlers activate only after current consent is accepted. Direct runtime messages and service-worker restarts cannot bypass the gate.

## Permission justifications

| Manifest entry | Feature justification | Data/capability involved | Limitation and disclosure |
|---|---|---|---|
| `storage` | Save theme, selected collection, pending capture and error handoff. | Local preferences and temporary status/capture data. | Chrome local storage only; no sync storage or developer server. |
| `contextMenus` | Save a selected range, image or linked file from an explicit right-click action. | User-selected webpage text or resource URL. | No background capture without the context-menu action. |
| `activeTab` | Support user-invoked active-tab operations and browser-controlled visible-tab actions. | The active tab chosen by the user. | Used for current user action, not background browsing history. |
| `scripting` | Recover a missing packaged content-script listener in the intended tab and permitted frames. | DOM access needed for the existing capture/transfer feature. | Bounded recovery only; no arbitrary remote script execution. |
| `sidePanel` | Provide ClipRelay’s primary collection and transfer interface. | The extension’s local collection UI. | Required for the product’s core user-facing workflow. |
| `tabs` | Query active tab identity, URL/title, send bounded messages and capture the visible tab. | Active destination identity and visible-tab screenshot. | Used to verify destination identity and user-requested screenshot/transfer operations. |
| `<all_urls>` host permission | Operate on arbitrary user-selected webpages for universal capture, destination detection, original-asset capture and transfer. | Page DOM structure, selected content when requested, source/destination URLs and compatible controls. | Broad access is central to the universal feature; it does not mean ClipRelay stores every page or logs browsing history. Chrome site-access restrictions still apply. |

No additional permissions should be requested without a new feature review and updated disclosures.

## User-data disclosure mapping

The Store dashboard must be completed from the actual product behavior, not from the absence of a backend. The following mapping is a recommendation for developer review:

| Category | Repository assessment | Local/transmitted behavior | Dashboard recommendation and evidence |
|---|---|---|---|
| Personally identifiable information | May be present in user-selected text, clipboard data, filenames, source metadata or URLs; not separately targeted. | Stored locally when saved; sent to the selected destination when explicitly transferred; not received by the developer. | Disclose as possible user-selected content if the dashboard asks about content categories. Evidence: `entrypoints/content.ts`, `services/clipboard.service.ts`, `database/*`. |
| Health information | May be included in content the user deliberately selects or imports; no health API or inference. | Same local storage and explicit-transfer path. | Developer/legal review required; do not mark unused solely because there is no backend. |
| Financial and payment information | May be included in selected content/files; no payment processing or financial API. | Same local storage and explicit-transfer path. | Developer/legal review required; never publicly disclose actual values. |
| Authentication information | ClipRelay does not access cookies, password stores or tokens, but a user could select text containing such information. | Same local storage and explicit-transfer path. | Disclose the possibility only as required by the dashboard; do not claim token access. Review Chrome’s handling requirements. |
| Personal communications | Selected webpage/clipboard content may contain communications. | Local when saved; explicit destination transfer. | Recommend disclosure as possible user-selected website/clipboard content. |
| Location | No location API or background location collection. URLs or selected content may reveal location if the user chooses them. | Local metadata and explicit destination transfer if selected. | Developer review; not an intentional location feature. |
| Web history | Active-tab URL/title and page context are used for capture, destination identity and universal transfer; no browsing-history database is collected. | URL/title may be stored with captures; selected content may be transferred. | Disclose as necessary website/page access for the user-facing feature. Evidence: `entrypoints/background.ts`, `services/transfer.service.ts`, manifest `<all_urls>`. |
| User activity | Explicit clicks/selections, selected destination and transfer operations drive the feature; no analytics profile is built. | Operational state remains local; selected content can be sent to destination. | Explain in listing/policy as user-directed feature activity, not tracking. |
| Website content | Yes. DOM structure is inspected for destination detection; selected text, HTML-derived Markdown, images and files can be captured. | Local storage and explicit destination transfer. | Must be disclosed. Evidence: `entrypoints/content.ts`, `adapters/composer-resolver.ts`, `adapters/capability-engine.ts`. |

The developer should reconcile this table with the exact wording and checkboxes presented by the current Chrome Web Store Dashboard before submission.

## Limited Use declaration

Recommended declaration for developer review:

> ClipRelay uses information received from Chrome APIs and webpages only to provide and improve its single purpose: user-directed capture, local organization and transfer of selected content. ClipRelay does not sell user data, use it for personalized advertising, transfer it to data brokers or use it for credit or lending decisions. ClipRelay does not provide captured content to the developer through a backend. When a user explicitly transfers content, it is sent to the destination webpage selected by that user because that transfer is the product’s core function. ClipRelay limits data access and use to the practices described in its privacy policy and Chrome Web Store disclosures.

This statement must remain accurate if the implementation changes. It is not a substitute for the Dashboard’s own certification or legal review.

## Compliance questions and publication blockers

1. Replace `[Developer or legal entity name]` with the real responsible entity.
2. Replace `[Privacy contact email]` and `[Support email, if different]` with monitored addresses.
3. Host `PRIVACY.md` at a stable public HTTPS URL and enter that URL in the Chrome Web Store Developer Dashboard.
4. Reconcile the policy, Store listing, privacy fields and actual UI wording so they all disclose the same collection, use and sharing practices.
5. Review the implemented first-use disclosure and affirmative consent flow in `entrypoints/sidepanel/App.tsx`. Confirm its final wording against the hosted policy and Store listing before publication.
6. Prominently describe webpage access, selected webpage/clipboard content, screenshots, files and explicit third-party destination transfers in the Store listing and user-facing product experience.
7. Obtain legal review for jurisdiction-specific obligations, including children’s privacy, GDPR/UK GDPR, CCPA/CPRA, India’s DPDP Act and any sensitive-data requirements. No compliance certification is made here.
8. Review the fact that original-asset capture permits user-selected HTTP resources and determine whether additional Store disclosure or a product restriction is required for secure-transmission expectations.
9. Complete the Dashboard’s data-use, user-data certification, single-purpose, permission and Limited Use fields using current Store wording.
10. Confirm developer account contact information and provide meaningful support.
11. Re-run live destination regression tests with synthetic data and verify that screenshots, listing claims, privacy disclosures and permission justifications match the released build.
12. Re-check official Chrome policies immediately before submission because Google may update them.

## Publication checklist

- [ ] Developer/legal entity confirmed.
- [ ] Privacy and support contacts confirmed and monitored.
- [ ] Privacy policy hosted at a stable HTTPS URL.
- [ ] Policy URL entered in the Chrome Web Store Dashboard.
- [ ] Store description and screenshots explain the single purpose and broad webpage access.
- [ ] Prominent in-product disclosure and affirmative informed consent reviewed and implemented/approved.
- [ ] Dashboard data categories reconciled with the mapping above.
- [ ] Every permission justified in the Dashboard.
- [ ] Limited Use declaration completed.
- [ ] Privacy policy, listing, privacy fields and build cross-checked.
- [ ] Legal/jurisdiction review completed.
- [ ] Live destination tests completed with synthetic data.
- [ ] Final production build, dependency audits and security review rerun.

## Repository change boundary

The consent remediation adds only the permitted first-use privacy disclosure, consent-version state and enforcement at existing data-handling boundaries. It does not change CSS, branding, collections, IndexedDB schemas, permissions, transfer strategies or destination integrations. No encryption-at-rest or HTTP compatibility change was made; both require explicit product/legal approval because they could change behavior or create migration obligations.
