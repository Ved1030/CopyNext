# ClipRelay privacy

Collections, selected text, source metadata and original attachment blobs stay in local Dexie/IndexedDB. This storage is not encrypted or synchronized. Existing records and schema versions are preserved.

No backend, analytics, paid API, account, cloud processing, AI model, authentication-token access or private platform API is used.

Capture occurs only after a Save selection/context-menu action, Screenshot click, Add files selection, Paste content click or explicit paste/save action. A lightweight selection listener retains only the current DOM range or native field selection offsets in page memory so focus changes do not discard the user's selection. Serialization and saving happen only on request. The extension does not monitor clipboard contents, observe conversations, inject message buttons or capture entire pages automatically.

Screenshot uses Chrome's visible-tab PNG API and saves the image bytes locally. It does not capture the extension side panel. Original images/files are fetched with the page's ordinary browser access; CORS, authentication, CSP and browser restrictions are respected. Failed image/file fetches are reported, with manual upload as fallback.

Permissions: storage for local preferences/capture handoff; contextMenus for explicit capture; tabs/activeTab for choosing the destination and screenshot window; scripting for one missing-content-script recovery; sidePanel for the interface. All-site host access supports ordinary webpage selection and visible-tab screenshots. Chrome can restrict site access, and file URLs require separate file-access permission. Browser security, CORS, authentication and destination upload limits still apply.

Transfer explicitly shares only checked items with the selected destination page. That site can see inserted text and may upload attachments immediately, before prompt submission. ClipRelay never submits prompts. File-input insertion is reported as attempted unless actual destination upload presence has been verified.

Diagnostic scripts report structural DOM metadata without conversation text, input values, credentials, tokens, file names or bytes. Automated tests use separate disposable browser profiles and do not open or clear the user's real database.