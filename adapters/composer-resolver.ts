import type { PlatformId } from '@/types';


const responseSelector = [
  '[data-chatgpt-assistant-response]',
  '[data-response-body]',
  '[data-markdown-text-style="assistant-message"]',
  '[data-turn-response="answer"]',
  '[data-message-author-role="user"]',
  '[data-testid*="message-content" i]',
].join(',');

function isElement(node: Element | null): node is HTMLElement {
  return !!node && node.nodeType === 1;
}

export function isInsideMessageResponse(element: Element | null): boolean {
  return !!element?.closest(responseSelector);
}

export function isWritableEditor(element: Element | null): element is HTMLElement {
  if (!isElement(element) || element.isConnected === false) return false;
  if (element.closest('[hidden], [inert], [aria-hidden="true"], [role="search"], [role="searchbox"], pre, code')) return false;
  if (/search|title|start writing|writing block/i.test([element.getAttribute('aria-label'), element.getAttribute('placeholder')].join(' '))) return false;
  const getComputedStyle = element.ownerDocument.defaultView?.getComputedStyle;
  const style = typeof getComputedStyle === 'function' ? getComputedStyle.call(element.ownerDocument.defaultView, element) : undefined;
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

function selectorList(platform: PlatformId): string[] {
  switch (platform) {
    case 'chatgpt':
      return [
        '#prompt-textarea',
        '[data-testid="prompt-textarea"]',
        'textarea[name="prompt"]',
        '[contenteditable="true"][aria-label*="Ask ChatGPT" i]',
        '[contenteditable="true"][aria-label*="Message" i]',
        '[contenteditable="true"][aria-label*="Prompt" i]',
        '[contenteditable="true"][data-id="composer"]',
        '[contenteditable="true"][data-testid*="composer" i]',
        'textarea[placeholder*="Message" i]',
        'textarea[aria-label*="Message" i]',
        'textarea[aria-label*="Ask ChatGPT" i]',
        'textarea[data-id="composer"]',
      ];
    case 'claude':
      return [
        '[data-testid*="composer" i][contenteditable="true"]',
        'fieldset [contenteditable="true"]',
        '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
        '[contenteditable="true"][aria-label*="prompt" i]',
      ];
    case 'gemini':
      return [
        'rich-textarea [contenteditable="true"]',
        '[contenteditable="true"][aria-label*="prompt" i]',
        '[contenteditable="true"][aria-label*="message" i]',
      ];
    case 'deepseek':
      return [
        'textarea[placeholder*="message" i]',
        '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
      ];
    default:
      return [
        'textarea[placeholder*="message" i]',
        'textarea[aria-label*="message" i]',
        'textarea[name="prompt"]',
        '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
        '[role="textbox"][contenteditable="true"][aria-label*="prompt" i]',
        '[contenteditable="true"][aria-label*="prompt" i]',
      ];
  }
}

function semanticContainer(element: HTMLElement): HTMLElement | null {
  const match = element.closest('form, [data-testid*="composer" i], [data-testid*="prompt" i], [aria-label*="composer" i], [aria-label*="prompt" i]') as HTMLElement | null;
  if (match === element && element.getAttribute('data-testid')?.toLowerCase().includes('prompt')) return element.closest('form') as HTMLElement | null;
  return match;
}

export function resolveComposerForPlatform(platform: PlatformId, doc: Document = document): HTMLElement | null {
  const candidates = new Set<HTMLElement>();
  for (const element of Array.from(doc.querySelectorAll<HTMLElement>(selectorList(platform).join(',')))) {
    if (isWritableEditor(element)) candidates.add(element);
  }
  // An arbitrary score must never break a tie between unrelated editors.
  return candidates.size === 1 ? [...candidates][0]! : null;
}

export function resolveFileInputForComposer(editor: HTMLElement | null, platform: PlatformId = 'generic'): HTMLInputElement | null {
  if (!editor || !isWritableEditor(editor)) return null;
  
  // Platform-specific file input selectors
  const platformSelectors: Record<PlatformId, string[]> = {
    chatgpt: [
      'input[type="file"][accept*="image"]',
      'input[type="file"][accept*="pdf"]',
      'input[type="file"][multiple]',
      'input[type="file"]',
    ],
    claude: [
      'input[type="file"][accept*="image"]',
      'input[type="file"][accept*="pdf"]',
      'input[type="file"][multiple]',
      'input[type="file"]',
    ],
    gemini: [
      'input[type="file"]',
    ],
    deepseek: [
      'input[type="file"]',
    ],
    generic: [
      'input[type="file"][multiple]',
      'input[type="file"]',
    ],
  };
  
  const selectors = platformSelectors[platform] || platformSelectors.generic;
  
  // First try: search within semantic container of the composer
  const container = semanticContainer(editor) || editor.parentElement;
  if (container) {
    for (const selector of selectors) {
      const inputs = Array.from(container.querySelectorAll<HTMLInputElement>(selector))
        .filter((input) => !input.disabled && !input.readOnly && !input.hasAttribute('disabled') && !input.hasAttribute('readonly'));
      if (inputs.length > 0) return inputs[0] ?? null;
    }
  }
  
  // Second try: search in the entire document for platform-specific file inputs near the composer
  for (const selector of selectors) {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(selector))
      .filter((input) => !input.disabled && !input.readOnly && !input.hasAttribute('disabled') && !input.hasAttribute('readonly'));
    if (inputs.length > 0) {
      // Prefer inputs that are near the composer
      const composerRect = editor.getBoundingClientRect();
      const nearby = inputs.find(input => {
        const rect = input.getBoundingClientRect();
        return Math.abs(rect.top - composerRect.top) < 500 || Math.abs(rect.left - composerRect.left) < 500;
      });
      return (nearby ?? inputs[0]) ?? null;
    }
  }
  
  return null;
}

export function setNativeInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(input, value);
}

export function verifyEditorContains(editor: HTMLElement, text: string): boolean {
  if (!text) return false;
  const needle = text;
  const tag = editor.tagName.toLowerCase();
  return ((tag === 'input' || tag === 'textarea') ? (editor as HTMLInputElement | HTMLTextAreaElement).value : editor.innerText || editor.textContent || '').includes(needle);
}
