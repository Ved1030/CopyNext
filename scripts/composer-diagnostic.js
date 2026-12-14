// Run once in the affected page's DevTools Console. Read-only: no text/value,
// HTML, URL paths, file names/bytes, cookies, tokens or private APIs are read.
(() => {
  const selectors = ['#prompt-textarea', '[data-testid="prompt-textarea"]', 'textarea[name="prompt"]', '[contenteditable="true"][aria-label*="message" i]', 'textarea[placeholder*="message" i]', 'textarea[aria-label*="message" i]'];
  const response = '[data-chatgpt-assistant-response],[data-response-body],[data-markdown-text-style="assistant-message"],[data-turn-response="answer"],[data-message-author-role="user"],[data-testid*="message-content" i]';
  const knownLabel = value => value && /^(ask chatgpt|start writing|message.*|prompt.*|send.*|stop.*|dictate|start voice|add files.*|attach.*|search.*)$/i.test(value) ? value : value ? '[other label withheld]' : null;
  const metadata = e => ({
    tag: e.tagName.toLowerCase(),
    id: e.id === 'prompt-textarea' ? e.id : e.id ? '[other id withheld]' : null,
    role: e.getAttribute('role'),
    contenteditable: e.getAttribute('contenteditable'),
    ariaLabel: knownLabel(e.getAttribute('aria-label')),
    placeholder: knownLabel(e.getAttribute('placeholder')),
    dataPlaceholder: knownLabel(e.getAttribute('data-placeholder')),
    dataAttributeNames: [...e.attributes].map(a => a.name).filter(n => n.startsWith('data-')),
    testId: /^(prompt-textarea|composer|send-button)$/.test(e.getAttribute('data-testid') || '') ? e.getAttribute('data-testid') : null,
  });
  const candidates = [...document.querySelectorAll('textarea,input[type="text"],input[type="search"],[contenteditable],[role="textbox"]')].slice(0, 100).map((e, index) => {
    const matchedSelectors = selectors.filter(s => e.matches(s));
    const reasons = [];
    const style = getComputedStyle(e);
    if (!e.isConnected) reasons.push('disconnected');
    if (e.hidden || e.getAttribute('aria-hidden') === 'true') reasons.push('hidden attribute');
    if (style.display === 'none' || style.visibility === 'hidden') reasons.push('hidden computed style');
    if (e.disabled || e.readOnly) reasons.push('disabled or read-only native editor');
    if (e.getAttribute('contenteditable') === 'false' || e.getAttribute('aria-readonly') === 'true') reasons.push('read-only attribute');
    if (e.closest(response)) reasons.push('inside current response exclusion selector');
    if (!(e.isContentEditable || e.getAttribute('contenteditable') === 'true' || /^(TEXTAREA|INPUT)$/.test(e.tagName) || e.getAttribute('role') === 'textbox')) reasons.push('not writable editor semantics');
    if (!matchedSelectors.length) reasons.push('matches none of current ChatGPT selectors');
    const ancestors = [];
    for (let a = e.parentElement, depth = 0; a && depth < 7; a = a.parentElement, depth++) {
      ancestors.push({ ...metadata(a), depth, controls: [...a.querySelectorAll('button[aria-label],button[data-testid],input[type="file"]')].slice(0, 20).map(b => ({ ...metadata(b), type: b.getAttribute('type') })), containsFileInput: !!a.querySelector('input[type="file"]') });
    }
    const r = e.getBoundingClientRect();
    return { index, ...metadata(e), matchedSelectors, currentRejectionReasons: reasons, connected: e.isConnected, writable: e.isContentEditable || e.tagName === 'TEXTAREA', hasRenderedBox: r.width > 0 && r.height > 0, hiddenAncestor: !!e.closest('[hidden],[aria-hidden="true"]'), ancestors };
  });
  const report = { diagnosticVersion: 1, platform: location.hostname === 'chatgpt.com' || location.hostname === 'chat.openai.com' ? 'chatgpt' : 'other', candidateCount: candidates.length, truncated: document.querySelectorAll('textarea,input[type="text"],input[type="search"],[contenteditable],[role="textbox"]').length > 100, candidates };
  console.log(JSON.stringify(report, null, 2));
  return report;
})();
