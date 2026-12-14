// ClipRelay Destination Diagnostic Script
// Run in Chrome DevTools Console on the target page (Google Search, Gemini, etc.)
// This script reports DOM evidence for composer/editor detection without collecting sensitive data.

(() => {
  const responseSelector = [
    '[data-chatgpt-assistant-response]',
    '[data-response-body]',
    '[data-markdown-text-style="assistant-message"]',
    '[data-turn-response="answer"]',
    '[data-message-author-role="user"]',
    '[data-testid*="message-content" i]',
  ].join(',');

  function isElement(node: Node | null): node is Element {
    return !!node && node.nodeType === 1;
  }

  function isInsideMessageResponse(element: Element | null): boolean {
    return !!element?.closest(responseSelector);
  }

  function isWritableEditor(element: Element | null): element is HTMLElement {
    if (!isElement(element) || element.isConnected === false) return false;
    if (element.closest('[hidden], [inert], [aria-hidden="true"], [role="search"], [role="searchbox"], pre, code')) return false;
    if (/search|title|start writing|writing block/i.test([element.getAttribute('aria-label'), element.getAttribute('placeholder')].join(' '))) return false;
    const style = element.ownerDocument.defaultView?.getComputedStyle?.(element);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    if (style && element.getClientRects().length === 0) return false;
    const tag = element.tagName.toLowerCase();
    if (tag === 'textarea' || tag === 'input') {
      const input = element as HTMLInputElement | HTMLTextAreaElement;
      if (input.disabled || input.readOnly || input.hasAttribute('disabled') || input.hasAttribute('readonly')) return false;
      if (tag === 'input' && !['text', ''].includes((input as HTMLInputElement).type)) return false;
    }
    if (element.getAttribute('contenteditable') === 'false' || element.getAttribute('aria-readonly') === 'true') return false;
    if (isInsideMessageResponse(element)) return false;
    return element.isContentEditable || element.getAttribute('contenteditable') === 'true' || tag === 'textarea' || tag === 'input' || element.getAttribute('role') === 'textbox';
  }

  function getCandidates(doc: Document) {
    const candidates = [];
    // Search for all potentially writable elements
    const allElements = doc.querySelectorAll<HTMLElement>('textarea, input, [contenteditable="true"], [role="textbox"]');
    for (const el of allElements) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const isVisible = style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      const writable = isWritableEditor(el);
      const tag = el.tagName.toLowerCase();
      const type = tag === 'input' ? (el as HTMLInputElement).type : '';
      const attrs = {
        id: el.id,
        class: el.className,
        'aria-label': el.getAttribute('aria-label'),
        placeholder: el.getAttribute('placeholder'),
        name: el.getAttribute('name'),
        role: el.getAttribute('role'),
        'contenteditable': el.getAttribute('contenteditable'),
        'data-testid': el.getAttribute('data-testid'),
        disabled: el.hasAttribute('disabled'),
        readonly: el.hasAttribute('readonly'),
      };
      candidates.push({
        tag,
        type,
        isVisible,
        writable,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        attrs,
        ancestorTags: Array.from(el.closest('*')?.querySelectorAll('*') || []).slice(0, 5).map(e => e.tagName.toLowerCase()),
        frame: window !== window.top ? 'iframe' : 'top',
        frameUrl: window.location.href,
      });
    }
    return candidates;
  }

  // Platform-specific selectors for comparison
  const platformSelectors = {
    chatgpt: [
      '#prompt-textarea', '[data-testid="prompt-textarea"]', 'textarea[name="prompt"]',
      '[contenteditable="true"][aria-label*="Ask ChatGPT" i]', '[contenteditable="true"][aria-label*="Message" i]',
      '[contenteditable="true"][data-id="composer"]', '[contenteditable="true"][data-testid*="composer" i]',
      'textarea[placeholder*="Message" i]', 'textarea[aria-label*="Message" i]',
      'textarea[aria-label*="Ask ChatGPT" i]', 'textarea[data-id="composer"]',
    ],
    claude: [
      '[data-testid*="composer" i][contenteditable="true"]', 'fieldset [contenteditable="true"]',
      '[role="textbox"][contenteditable="true"][aria-label*="message" i]', '[contenteditable="true"][aria-label*="prompt" i]',
    ],
    gemini: [
      'rich-textarea [contenteditable="true"]', '[contenteditable="true"][aria-label*="Ask Gemini" i]',
      '[contenteditable="true"][placeholder*="Ask Gemini" i]', '[contenteditable="true"][aria-label*="prompt" i]',
      '[contenteditable="true"][aria-label*="message" i]', 'textarea[placeholder*="Ask Gemini" i]',
      'textarea[aria-label*="Ask Gemini" i]',
    ],
    deepseek: [
      'textarea[placeholder*="message" i]', '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
    ],
    generic: [
      'textarea[placeholder*="message" i]', 'textarea[aria-label*="message" i]',
      'textarea[name="prompt"]', '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
      '[role="textbox"][contenteditable="true"][aria-label*="prompt" i]', '[contenteditable="true"][aria-label*="prompt" i]',
    ],
  };

  function matchesSelector(el: Element, selector: string): boolean {
    try { return el.matches(selector); } catch { return false; }
  }

  function checkPlatformSelectors(doc: Document, platform: keyof typeof platformSelectors) {
    const results = [];
    for (const selector of platformSelectors[platform]) {
      try {
        const elements = Array.from(doc.querySelectorAll<HTMLElement>(selector));
        for (const el of elements) {
          const writable = isWritableEditor(el);
          const rect = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          const isVisible = style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
          results.push({ selector, matches: true, element: { tag: el.tagName.toLowerCase(), writable, isVisible, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, attrs: {
            id: el.id, class: el.className, 'aria-label': el.getAttribute('aria-label'), placeholder: el.getAttribute('placeholder'), name: el.getAttribute('name'), role: el.getAttribute('role'), 'contenteditable': el.getAttribute('contenteditable'), 'data-testid': el.getAttribute('data-testid'),
          }}});
        }
      } catch (e) {
        results.push({ selector, matches: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return results;
  }

  // File input detection
  const fileInputSelectors = {
    chatgpt: ['input[type="file"][accept*="image"]', 'input[type="file"][accept*="pdf"]', 'input[type="file"][multiple]', 'input[type="file"]'],
    claude: ['input[type="file"][accept*="image"]', 'input[type="file"][accept*="pdf"]', 'input[type="file"][multiple]', 'input[type="file"]'],
    gemini: ['input[type="file"]'],
    deepseek: ['input[type="file"]'],
    generic: ['input[type="file"][multiple]', 'input[type="file"]'],
  };

  function checkFileInputs(doc: Document) {
    const results = {};
    for (const [platform, selectors] of Object.entries(fileInputSelectors)) {
      const found = [];
      for (const selector of selectors) {
        try {
          const inputs = Array.from(doc.querySelectorAll<HTMLInputElement>(selector))
            .filter(input => !input.disabled && !input.readOnly && !input.hasAttribute('disabled') && !input.hasAttribute('readonly'));
          if (inputs.length > 0) {
            found.push(...inputs.map(input => ({
              selector,
              accept: input.accept,
              multiple: input.multiple,
              rect: input.getBoundingClientRect(),
            })));
          }
        } catch { /* ignore */ }
      }
      results[platform] = found;
    }
    return results;
  }

  // Detect current platform
  const hostname = window.location.hostname;
  let detectedPlatform = 'generic';
  if (hostname === 'chatgpt.com' || hostname === 'chat.openai.com') detectedPlatform = 'chatgpt';
  else if (hostname === 'claude.ai') detectedPlatform = 'claude';
  else if (hostname === 'gemini.google.com') detectedPlatform = 'gemini';
  else if (hostname === 'chat.deepseek.com') detectedPlatform = 'deepseek';
  else if (hostname === 'www.google.com' || hostname === 'google.com') detectedPlatform = 'google';

  // Run diagnostics
  const allCandidates = getCandidates(document);
  const writableCandidates = allCandidates.filter(c => c.writable);
  const visibleWritableCandidates = writableCandidates.filter(c => c.isVisible);
  const platformMatches = checkPlatformSelectors(document, detectedPlatform as keyof typeof platformSelectors);
  const fileInputs = checkFileInputs(document);
  const currentSelection = window.getSelection();
  const hasSelection = currentSelection && currentSelection.rangeCount > 0 && !currentSelection.isCollapsed;
  const activeElement = document.activeElement;
  const activeElementInfo = activeElement ? {
    tag: activeElement.tagName.toLowerCase(),
    id: activeElement.id,
    class: activeElement.className,
    isInput: activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement,
    isContentEditable: activeElement.isContentEditable,
  } : null;

  const result = {
    timestamp: new Date().toISOString(),
    url: window.location.href,
    hostname,
    detectedPlatform,
    frame: window !== window.top ? 'iframe' : 'top',
    activeElement: activeElementInfo,
    hasTextSelection: hasSelection,
    totalCandidates: allCandidates.length,
    writableCandidates: writableCandidates.length,
    visibleWritableCandidates: visibleWritableCandidates.length,
    candidates: visibleWritableCandidates.slice(0, 20), // Limit output
    platformSelectorMatches: platformMatches.filter(m => m.matches).slice(0, 20),
    fileInputs,
  };

  // Output as JSON for easy copying
  console.log('=== ClipRelay Destination Diagnostic ===');
  console.log(JSON.stringify(result, null, 2));
  console.log('=== End Diagnostic ===');
  
  // Also output a summary
  console.log('\n--- SUMMARY ---');
  console.log(`Platform: ${detectedPlatform} (${hostname})`);
  console.log(`Frame: ${window !== window.top ? 'iframe' : 'top'}`);
  console.log(`Total candidates: ${allCandidates.length}`);
  console.log(`Writable candidates: ${writableCandidates.length}`);
  console.log(`Visible & writable: ${visibleWritableCandidates.length}`);
  console.log(`Platform selector matches: ${platformMatches.filter(m => m.matches).length}`);
  console.log(`File inputs found:`, Object.fromEntries(Object.entries(fileInputs).map(([k, v]) => [k, v.length])));
  
  return result;
})();