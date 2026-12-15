// ClipRelay universal destination diagnostic.
// Read-only: no values, text, URLs, cookies, credentials, tokens, file names,
// bytes or private page APIs are collected.
(() => {
  const roots = (root) => {
    const result = [root];
    for (const element of root.querySelectorAll('*')) if (element.shadowRoot?.mode === 'open') result.push(...roots(element.shadowRoot));
    return result;
  };
  const styleInfo = (element) => {
    const style = getComputedStyle(element); const rect = element.getBoundingClientRect();
    return { connected: element.isConnected, visible: style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0, enabled: !element.disabled && !element.hasAttribute('disabled'), readonly: !!element.readOnly || element.getAttribute('aria-readonly') === 'true' };
  };
  const metadata = (element) => ({ tag: element.tagName.toLowerCase(), type: element.getAttribute('type'), role: element.getAttribute('role'), contenteditable: element.getAttribute('contenteditable'), ariaLabelPresent: !!element.getAttribute('aria-label'), placeholderPresent: !!element.getAttribute('placeholder'), dataAttributeNames: [...element.attributes].map((attribute) => attribute.name).filter((name) => name.startsWith('data-')), ...styleInfo(element) });
  const isWritable = (element) => {
    const tag = element.tagName.toLowerCase();
    const native = tag === 'textarea' || tag === 'input';
    const editable = element.isContentEditable || element.getAttribute('contenteditable') === 'true' || element.getAttribute('contenteditable') === '' || element.getAttribute('role') === 'textbox';
    return (native || editable) && styleInfo(element).enabled && !styleInfo(element).readonly && element.getAttribute('contenteditable') !== 'false' && !(tag === 'input' && ['password', 'hidden', 'checkbox', 'radio', 'file'].includes(element.type));
  };
  const candidates = roots(document).flatMap((root) => [...root.querySelectorAll('textarea, input, [contenteditable], [role="textbox"]')]);
  const writable = candidates.filter(isWritable);
  const controls = roots(document).flatMap((root) => [...root.querySelectorAll('button, [role="button"], [tabindex]')]).filter((element) => /attach|upload|paperclip|add file|add attachment|insert file|drop file/i.test([element.getAttribute('aria-label'), element.getAttribute('title'), element.textContent].filter(Boolean).join(' ')));
  const inputs = roots(document).flatMap((root) => [...root.querySelectorAll('input[type="file"]')]).filter((input) => styleInfo(input).enabled);
  const dropZones = roots(document).flatMap((root) => [...root.querySelectorAll('[data-dropzone], [data-drop-zone], [aria-label*="drop" i]')]);
  const frames = [...document.querySelectorAll('iframe')].map((frame) => { try { return { accessible: !!frame.contentDocument, candidateCount: frame.contentDocument?.querySelectorAll('textarea, input, [contenteditable], [role="textbox"]').length || 0 }; } catch { return { accessible: false, candidateCount: 0 }; } });
  const result = {
    diagnosticVersion: 2, platformIndependent: true, frame: window === window.top ? 'top' : 'iframe', candidateCount: candidates.length,
    candidates: candidates.slice(0, 100).map((element) => ({ ...metadata(element), writable: isWritable(element), focused: element === document.activeElement, rejectionReasons: isWritable(element) ? [] : ['not-writable-or-disallowed'] })),
    lastFocusedWritable: writable.includes(document.activeElement) ? metadata(document.activeElement) : null,
    attachmentControls: controls.slice(0, 50).map(metadata),
    fileInputs: inputs.map((input) => ({ accept: input.getAttribute('accept') || '', multiple: input.multiple || input.hasAttribute('multiple'), visible: styleInfo(input).visible })),
    dropZoneCount: dropZones.length, accessibleFrames: frames,
    capabilities: { writableText: writable.length > 0, candidateCount: writable.length, fileInputs: inputs.length, attachmentControls: controls.length, dropZones: dropZones.length, acceptsImages: inputs.length === 0 || inputs.some((input) => /image|\*/i.test(input.accept)), acceptsDocuments: inputs.length === 0 || inputs.some((input) => /pdf|document|application|text|\*/i.test(input.accept)), acceptsMultiple: inputs.some((input) => input.multiple || input.hasAttribute('multiple')) },
  };
  console.log(JSON.stringify(result, null, 2));
  return result;
})();
