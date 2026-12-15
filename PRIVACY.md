# ClipRelay Privacy Policy

**Effective date:** [Confirm before publication: December 16, 2026]
**Last updated:** December 16, 2026
**Product:** ClipRelay — “Copy anything. Paste anywhere.”
**Privacy contact:** [Privacy contact email]
**Developer or legal entity:** [Developer or legal entity name]

This Privacy Policy explains how ClipRelay, a Chrome browser extension, processes information when you use it to capture, organize, store and transfer text and multimedia content. It applies to the ClipRelay extension, its local data storage and its user-directed interactions with webpages.

The placeholders above must be completed before publication. This policy is documentation, not legal advice or a certification of Chrome Web Store approval.

## What ClipRelay does

ClipRelay is a local-first Manifest V3 extension. It lets you save selected webpage content, clipboard content, screenshots, images, PDFs, documents and other supported files into local collections, and explicitly transfer selected items to a destination webpage.

ClipRelay does not currently provide user accounts, cloud synchronization, a developer-controlled backend, advertising infrastructure, analytics, telemetry or a developer-operated AI service.

## Information ClipRelay processes

Depending on the actions you take, ClipRelay may process:

- Text selected on a webpage, including Markdown or text derived from selected HTML.
- Clipboard text, HTML, images and browser-exposed files after you choose the Paste content action or paste into the note editor.
- PNG screenshots captured from the visible browser tab after you choose Screenshot.
- Images, PDFs, documents and other files that you explicitly import, paste, capture or save.
- File names, MIME types, sizes, checksums and other attachment metadata needed to store, display and transfer files.
- Collection names, descriptions, item text, source platform labels and other collection metadata.
- Source webpage URLs and titles when they are available from a capture or selected tab.
- The active destination tab’s URL, title, origin and compatible-composer information needed to verify and perform a transfer.
- Extension preferences and temporary handoff values, such as the selected collection, theme, pending capture and error status.

The content you choose may contain personal, financial, health-related, confidential, authentication-related or other sensitive information. ClipRelay does not need to know the sensitivity of selected content to process it, so review content before saving or transferring it.

ClipRelay does not separately request browser cookies, passwords, authentication tokens, browsing history databases or location services. It may still process a URL or webpage content that reveals such information if you deliberately select, save or transfer it. Password fields and unrelated response blocks are excluded from destination composer selection where the extension can identify them.

## How information is accessed

ClipRelay’s content script is configured for ordinary webpages so it can support universal selection capture, destination detection and transfer. When the extension is active on a permitted webpage, it may inspect limited DOM structure, accessibility attributes, editability, focus state and destination controls to determine whether a compatible destination exists. This automatic detection is not the same as saving the page or continuously recording its content.

ClipRelay accesses user content through actions such as:

- Save selection or a context-menu selection action.
- Right-click capture of an image or file link.
- Screenshot after you click Screenshot.
- File import after you choose files through Add files.
- Clipboard reading after you click Paste content, or clipboard data supplied by an explicit paste event in the note editor.
- Saving a note or pasted content.
- Explicit transfer of checked collection items to the selected destination webpage.

ClipRelay does not continuously monitor the clipboard, collect a browsing-history log, or automatically capture entire pages or conversations. A small amount of selection and focus state may be held in page memory so an explicit capture can use the selection after focus changes; serialization and saving occur only when a capture action requests it.

## How information is used

ClipRelay uses processed information only to provide its core functionality:

- Capture and convert selected content.
- Organize content into local collections.
- Store original files and display metadata or previews.
- Detect compatible destination editors and attachment mechanisms.
- Transfer the items you select to the destination you confirm.
- Maintain local preferences and temporary capture handoff state.
- Maintain, secure and verify these features, including bounded file processing and duplicate-transfer protection.

ClipRelay does not use captured content for unrelated advertising, data brokerage, credit decisions or developer-operated AI training.

## Local storage

Collections, item metadata and original attachment blobs are stored in the browser profile using local IndexedDB. Local preferences and temporary capture/error handoff values use Chrome local storage. This storage is specific to the browser profile and is not configured for cloud synchronization.

ClipRelay does not provide application-level encryption at rest. Someone or software with access to the browser profile may be able to access browser-managed extension storage. Deleting an item in ClipRelay removes it from the extension’s managed records, but ClipRelay does not promise forensic erasure from storage media, backups or browser recovery mechanisms.

## Data transmission and destination websites

ClipRelay has no configured developer-controlled server for receiving or storing your captured content. However, “local-first” does not mean that content never leaves your device.

When you explicitly transfer selected items, ClipRelay sends the selected text and files to the destination webpage through the browser’s extension/content-script messaging path. The destination website can read the inserted content and may upload or otherwise process attachments immediately after insertion, even before you submit a prompt or form. ClipRelay does not automatically submit prompts or forms.

After transfer, the destination website’s privacy policy and data practices apply. ClipRelay cannot control how that website retains, processes, shares or trains on content you send to it. This policy makes no claim about the practices of ChatGPT, Claude, Gemini, Google Search, Google AI Studio, Lovable, Emergent or any other destination.

Original image/file capture can also make a network request to retrieve a resource that you explicitly select. The extension accepts browser-permitted `http`, `https`, `blob` and `data` resource forms as implemented; it does not turn an HTTP resource into HTTPS. Same-origin credentials are used only for same-origin asset requests, and cross-origin credentials are not automatically forwarded by ClipRelay. CORS, authentication, CSP and browser restrictions still apply.

Destination websites may make their own network requests after ClipRelay inserts content. Those requests are controlled by the destination and are not ClipRelay’s developer-controlled network service.

## Browser permissions and website access

The production manifest currently requests:

- **`storage`** — local preferences and temporary capture/error handoff.
- **`contextMenus`** — explicit right-click selection, image and file-link capture.
- **`activeTab`** — user-invoked active-tab behavior, including browser-controlled tab operations.
- **`scripting`** — one bounded recovery path that injects the packaged content script when a permitted page is missing its listener; ClipRelay does not inject arbitrary remote code.
- **`sidePanel`** — the ClipRelay side-panel interface.
- **`tabs`** — active-tab selection, URL/title and tab identity checks, tab messaging and visible-tab screenshot capture.
- **`<all_urls>` host access** — content-script operation on ordinary webpages for user-facing selection capture, universal destination detection, original-asset capture and transfer.

Broad website access is necessary for the declared universal workflow, because the user may choose an unfamiliar webpage as a capture source or destination. It also means the content script can run on many ordinary webpages. Chrome may restrict access to particular sites or browser-controlled pages, and file URLs require the user’s separate browser file-access setting where applicable.

ClipRelay does not request `cookies`, `clipboardRead`, `clipboardWrite`, `webRequest`, `downloads`, `debugger`, `unlimitedStorage`, `nativeMessaging`, optional host permissions or `web_accessible_resources`.

## Data sharing and sale

ClipRelay does not sell, rent or provide captured content to advertisers, data brokers or credit/lending services. It does not use captured content for targeted advertising. The developer does not receive captured content through a configured backend.

The important exception is a transfer you explicitly request: the selected destination webpage receives the content needed to provide the transfer feature. A user-selected resource host may also receive the ordinary request needed to retrieve an explicitly captured asset. These recipients are not controlled by this policy, and their own terms and privacy practices apply.

ClipRelay does not claim that a destination website will not use transferred content for its own training, retention, advertising or other purposes.

## Analytics, tracking and advertising

The current repository contains no analytics SDK, telemetry endpoint, advertising tracker, tracking pixel, developer-controlled cookie use, crash-reporting service, background clipboard monitor or browsing-history collection. Destination websites may independently use their own analytics, cookies or advertising systems; ClipRelay cannot control those practices.

## Retention and deletion

Saved collections, items and original attachment files remain in ClipRelay’s local browser storage until you delete them, clear all ClipRelay data, clear the extension’s site/storage data or uninstall the extension. ClipRelay does not impose an automatic retention period on saved collections.

The extension provides controls for:

- Deleting an individual item and its attachments.
- Deleting an attachment.
- Deleting a collection and its items and attachments.
- Clearing all ClipRelay collections, items and attachments.

Pending capture and last-error handoff values are removed when consumed or refreshed. Preferences and status markers may remain in Chrome local storage until they are replaced or the extension storage is cleared.

Browser-managed storage behavior during or after uninstall is controlled by Chrome. ClipRelay does not perform a separate forensic wipe. Deleting data from ClipRelay does not delete copies already transferred to a destination website or saved elsewhere.

## Data security

ClipRelay uses a local-first architecture and applies safeguards appropriate to its browser-extension boundary, including:

- Sender authorization and runtime validation for extension messages.
- URL-scheme, payload-size, per-file and aggregate transfer bounds.
- Bounded streaming for remote asset capture and timeout handling.
- Same-origin credential handling for explicit asset requests.
- Destination tab/origin validation before and during transfer.
- Duplicate operation and duplicate attachment protection.
- Restricted Chrome local-storage access where the browser supports it.
- Packaged code and dependency audit verification; no configured remote executable code.

No security measure guarantees that data cannot be lost, exposed or misused. Local storage is not application-encrypted, and a destination website can access data after you intentionally transfer it.

## Your choices and controls

You choose what to capture, what to save, which collection to use, which items to check and which destination to transfer to. You can delete saved data, clear all ClipRelay data, restrict the extension’s site access through Chrome, disable the extension or uninstall it.

Restricting site access or disabling permissions can prevent selection capture, destination detection, screenshots or transfers on affected pages. You can avoid transferring sensitive content to destinations whose practices you do not accept.

## Children’s privacy

ClipRelay is a general-purpose browser tool and does not include age verification, parental-consent tooling or a child-directed service. The developer should obtain jurisdiction-specific legal advice about any age-related obligations before publication.

## International privacy considerations

ClipRelay is designed around user choice, purpose limitation and local storage, but this policy is not a representation of compliance with the GDPR, the CCPA/CPRA, India’s DPDP Act or any other jurisdiction-specific law. The developer should confirm the applicable legal entity, controller/processor roles, rights-request process, retention obligations and international-transfer analysis before publication.

## Chrome Web Store Limited Use statement

ClipRelay uses information received from Chrome APIs and webpages only to provide and improve its single purpose: user-directed capture, local organization and transfer of selected content. ClipRelay does not sell that information, use it for personalized advertising or transfer it to data brokers, and does not allow humans to read it except where legally required or otherwise permitted by applicable Chrome Web Store Limited Use requirements. Explicit transfers go to the destination selected by the user because that transfer is the product’s core function.

This statement does not constitute Chrome Web Store approval. The developer must complete the Store’s data disclosures and certifications accurately.

## Changes to this policy

The developer may update this policy when ClipRelay’s data practices, features or legal requirements change. The updated policy should be published at the privacy-policy URL listed in the Chrome Web Store Developer Dashboard, with an updated “Last updated” date. Any material change in data practices should also be disclosed through the product and Store listing as required by applicable policy.

## Contact

For privacy questions, deletion requests or support, contact:

- **Developer or legal entity:** [Developer or legal entity name]
- **Privacy contact:** [Privacy contact email]
- **Support contact:** [Support email, if different]
- **Published privacy policy URL:** [Privacy policy URL]

These are publication blockers until completed with real, monitored contact details. Do not publish this document with placeholders.
