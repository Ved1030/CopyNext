# Composer evidence collection

1. Open the affected existing ChatGPT conversation with the visible prompt.
2. Open Chrome DevTools (Ctrl+Shift+J), select the **top** page execution context, and run the contents of `scripts/composer-diagnostic.js` once.
3. Save the complete printed JSON as a `.json` or `.txt` file and attach that file. Pasting long output into the chat truncates it at 5,000 bytes. Repeat in a new chat and, if relevant, with the composer expanded. Run in the Console prompt, not a Live Expression (which evaluates repeatedly).
4. If Chrome blocks pasting, review the script and run it yourself using your normal DevTools workflow; no browser protection needs to be disabled by CopyNext.

The script only reports structural metadata. It never reads prompt/conversation text, input values, file names or bytes, full HTML, credentials, cookies, tokens or private APIs. Unknown label/ID values are withheld. It does not edit the page, attach files, insert text, submit a prompt, or install observers.

Required evidence: the actual editor's tag, role, contenteditable and label/placeholder attributes, current-selector matches and rejection reasons, ancestor data-attribute names, and nearby composer controls. Resolution changes remain pending until that evidence identifies a safe rule. Passing unit tests alone does not establish live compatibility.
