# ClipRelay universal transfer diagnostic

`scripts/destination-diagnostic.js` is a read-only, platform-independent utility for unfamiliar destinations. Run it once in the top-page DevTools Console when a structural snapshot is useful; it does not read prompt text, input values, file names, file bytes, URLs, cookies, credentials or tokens, and it does not mutate the page.

The report describes writable composer candidates, visibility and rejection reasons, focus history, semantic attachment controls, file-input accept/multiple metadata, drop zones, open shadow roots, same-origin accessible iframe counts and detected transfer capabilities. It does not claim that a transfer succeeded.

The same capability model is integrated into the transfer engine. In development builds, the `GET_TRANSFER_DIAGNOSTICS` runtime message exposes the bounded report for local debugging. Production builds disable that message and do not show verbose diagnostics in the UI.

Use the integrated diagnostic before considering a destination unsupported. A destination may expose a dynamic picker, portal-rendered attachment menu, clipboard path or drop zone even when no static file input is present.
