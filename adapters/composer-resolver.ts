import type { PlatformId } from "@/types";

const responseSelector = [
  "[data-chatgpt-assistant-response]",
  "[data-response-body]",
  '[data-markdown-text-style="assistant-message"]',
  '[data-turn-response="answer"]',
  '[data-message-author-role="assistant"]',
  '[data-message-author-role="user"]',
  '[data-testid*="message-content" i]',
].join(",");

export type ComposerMatchReason = 'selector' | 'last-focused' | 'unique-visible';

let lastFocusedEditor: HTMLElement | null = null;
let lastFocusedAt = 0;
let focusTrackingInstalled = false;
let focusTrackingCleanup: (() => void) | null = null;

export function getLastFocusedEditor(): HTMLElement | null {
  return lastFocusedEditor?.isConnected ? lastFocusedEditor : null;
}

function isVisibleElement(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  const style = view?.getComputedStyle ? view.getComputedStyle(element) : null;
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
  if (Number.parseFloat(style?.opacity || '1') === 0) return false;
  if (typeof element.getClientRects === 'function' && element.getClientRects().length === 0) return false;
  const rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : { width: 1, height: 1, bottom: 0 };
  return rect.width > 0 && rect.height > 0;
}

function editorScore(element: HTMLElement): number {
  const rect = element.getBoundingClientRect();
  const label = [element.getAttribute('aria-label'), element.getAttribute('placeholder'), element.getAttribute('name'), element.id].join(' ').toLowerCase();
  let score = 0;
  if (isVisibleElement(element)) score += 10;
  if (element === element.ownerDocument.activeElement) score += 8;
  if (lastFocusedEditor && (lastFocusedEditor === element || element.contains(lastFocusedEditor) || lastFocusedEditor.contains(element))) score += 20;
  if (/message|prompt|ask|chat|composer|search|query/.test(label)) score += 4;
  if (element.isContentEditable || element.getAttribute('contenteditable') === 'true') score += 2;
  if (rect.bottom > (element.ownerDocument.defaultView?.innerHeight ?? 800) * 0.45) score += 1;
  return score;
}

export function rememberFocusedEditor(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return;
  const candidate = target.closest<HTMLElement>('textarea, input, [contenteditable="true"], [contenteditable=""], [role="textbox"]') || target;
  // allowSearchFields here is generic; platform-specific filtering happens at resolve time.
  if (!candidate || !candidate.isConnected) return;
  if (!isWritableEditor(candidate, { allowSearchFields: true })) return;
  lastFocusedEditor = candidate;
  lastFocusedAt = Date.now();
}

export function installFocusTracking(doc: Document = document): () => void {
  if (focusTrackingInstalled || !doc) return () => {};
  focusTrackingInstalled = true;
  const onFocus = (e: FocusEvent) => rememberFocusedEditor(e.target);
  const onPointer = (e: PointerEvent) => rememberFocusedEditor(e.target);
  doc.addEventListener('focusin', onFocus, true);
  doc.addEventListener('pointerdown', onPointer, true);
  focusTrackingCleanup = () => {
    doc.removeEventListener('focusin', onFocus, true);
    doc.removeEventListener('pointerdown', onPointer, true);
    focusTrackingInstalled = false;
    focusTrackingCleanup = null;
    lastFocusedEditor = null;
    lastFocusedAt = 0;
  };
  return focusTrackingCleanup;
}

export function uninstallFocusTracking() {
  focusTrackingCleanup?.();
}

function isEquivalentEditor(a: HTMLElement | null, b: HTMLElement | null): boolean {
  if (!a || !b || !a.isConnected || !b.isConnected) return false;
  if (a === b || a.contains(b) || b.contains(a)) return true;
  const aLabel = [a.getAttribute('aria-label'), a.getAttribute('placeholder'), a.getAttribute('name'), a.id, a.tagName].join('|');
  const bLabel = [b.getAttribute('aria-label'), b.getAttribute('placeholder'), b.getAttribute('name'), b.id, b.tagName].join('|');
  const sameContainer = !!semanticContainer(a) && semanticContainer(a) === semanticContainer(b);
  return sameContainer && aLabel === bLabel;
}

function isElement(node: Element | null): node is HTMLElement {
  return !!node && node.nodeType === 1;
}

export function isInsideMessageResponse(element: Element | null): boolean {
  return !!element?.closest(responseSelector);
}

/**
 * Determines if an element is a writable editor suitable for text insertion.
 * For AI platforms, this excludes search fields and unrelated inputs.
 * For generic platforms, search inputs and standard text fields are acceptable.
 */
export function isWritableEditor(
  element: Element | null,
  options: { allowSearchFields?: boolean } = {},
): element is HTMLElement {
  const { allowSearchFields = false } = options;
  if (!isElement(element) || element.isConnected === false) return false;
  if (element.closest('[hidden], [inert], [aria-hidden="true"], pre, code'))
    return false;

  if (!allowSearchFields) {
    if (element.closest('[role="search"], [role="searchbox"]')) return false;
    if (
      /search|title|start writing|writing block/i.test(
        [
          element.getAttribute("aria-label"),
          element.getAttribute("placeholder"),
        ].join(" "),
      )
    )
      return false;
  }

  const getComputedStyle = element.ownerDocument.defaultView?.getComputedStyle;
  const style =
    typeof getComputedStyle === "function"
      ? getComputedStyle.call(element.ownerDocument.defaultView, element)
      : undefined;
  if (style && (style.display === "none" || style.visibility === "hidden"))
    return false;
  if (style && typeof element.getClientRects === 'function' && element.getClientRects().length === 0) return false;
  const tag = element.tagName.toLowerCase();
  if (tag === "textarea" || tag === "input") {
    const input = element as HTMLInputElement | HTMLTextAreaElement;
    if (
      input.disabled ||
      input.readOnly ||
      input.hasAttribute("disabled") ||
      input.hasAttribute("readonly")
    )
      return false;
    if (tag === 'input' && (input as HTMLInputElement).type === 'password') return false;
    if (
      tag === "input" &&
      !["text", "search", "url", "email", "tel", "number", ""].includes((input as HTMLInputElement).type)
    )
      return false;
  }
  if (
    element.getAttribute("contenteditable") === "false" ||
    element.getAttribute("aria-readonly") === "true"
  )
    return false;
  if (isInsideMessageResponse(element)) return false;
  const editable = element.isContentEditable || element.getAttribute("contenteditable") === "true" || element.getAttribute("contenteditable") === "";
  return editable || tag === "textarea" || tag === "input" || element.getAttribute("role") === "textbox";
}

function selectorList(platform: PlatformId): string[] {
  switch (platform) {
    case "chatgpt":
      return [
        "#prompt-textarea",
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
    case "claude":
      return [
        '[data-testid*="composer" i][contenteditable="true"]',
        'fieldset [contenteditable="true"]',
        '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
        '[contenteditable="true"][aria-label*="prompt" i]',
      ];
    case "gemini":
      return [
        'rich-textarea [contenteditable="true"]',
        '[contenteditable="true"][aria-label*="Ask Gemini" i]',
        '[contenteditable="true"][placeholder*="Ask Gemini" i]',
        '[contenteditable="true"][aria-label*="prompt" i]',
        '[contenteditable="true"][aria-label*="message" i]',
        'textarea[placeholder*="Ask Gemini" i]',
        'textarea[aria-label*="Ask Gemini" i]',
      ];
    case "deepseek":
      return [
        'textarea[placeholder*="message" i]',
        '[role="textbox"][contenteditable="true"][aria-label*="message" i]',
      ];
    case "google":
      return [
        'textarea[name="q"]',
        'input[name="q"]',
        'textarea[title="Search"]',
        'input[title="Search"]',
        '[role="combobox"][aria-label*="Search" i]',
        'textarea[aria-label*="Search" i]',
        'input[aria-label*="Search" i]',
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
  const match = element.closest(
    'form, [data-testid*="composer" i], [data-testid*="prompt" i], [aria-label*="composer" i], [aria-label*="prompt" i]',
  ) as HTMLElement | null;
  if (
    match === element &&
    element.getAttribute("data-testid")?.toLowerCase().includes("prompt")
  )
    return element.closest("form") as HTMLElement | null;
  return match;
}

/**
 * Collapses nested editor candidates that represent the same actual editor.
 * For example, a rich-textarea may contain an inner contenteditable div.
 */
function collapseNestedEditors(candidates: Set<HTMLElement>): Set<HTMLElement> {
  const result = new Set<HTMLElement>();
  const candidateArray = [...candidates];

  for (const candidate of candidateArray) {
    // Check if this candidate is a descendant of another candidate
    const hasAncestorInSet = candidateArray.some(
      (other) => other !== candidate && other.contains(candidate),
    );
    // Check if this candidate is an ancestor of another candidate
    const hasDescendantInSet = candidateArray.some(
      (other) => other !== candidate && candidate.contains(other),
    );

    // If it has an ancestor in the set, it's a nested inner editor - skip it
    // If it has descendants in the set, keep it (it's the outer container)
    if (!hasAncestorInSet) {
      result.add(candidate);
    }
  }

  return result;
}

function discoveryRoots(root: Document | ShadowRoot): Array<Document | ShadowRoot> {
  const result: Array<Document | ShadowRoot> = [root];
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    if (element.shadowRoot?.mode === 'open') result.push(...discoveryRoots(element.shadowRoot));
    if (element.tagName.toLowerCase() === 'iframe') {
      try { const frame = element as HTMLIFrameElement; if (frame.contentDocument) result.push(...discoveryRoots(frame.contentDocument)); } catch { /* cross-origin frame */ }
    }
  }
  return result;
}

function collectCandidates(platform: PlatformId, doc: Document): HTMLElement[] {
  const allowSearchFields = platform === 'generic' || platform === 'google';
  const candidates = new Set<HTMLElement>();
  const discoveredRoots = discoveryRoots(doc);
  for (const root of discoveredRoots) {
    for (const element of Array.from(root.querySelectorAll<HTMLElement>(selectorList(platform).join(',')))) {
      if (isWritableEditor(element, { allowSearchFields })) candidates.add(element);
    }
  }
  // Safe generic fallback: visible enabled text/search/textarea/contenteditable/role=textbox, but only when unique.
  if (platform === 'generic') {
    for (const root of discoveredRoots) {
      for (const element of Array.from(root.querySelectorAll<HTMLElement>('textarea, input, [contenteditable], [role="textbox"]'))) {
        if (isWritableEditor(element, { allowSearchFields: true })) candidates.add(element);
      }
    }
  }
  return [...collapseNestedEditors(candidates)];
}

export function resolveComposerCandidates(platform: PlatformId, doc: Document = document): HTMLElement[] {
  if (platform === 'gemini') {
    const c = resolveGeminiComposer(doc);
    if (c) return [c];
  }
  if (platform === 'google') {
    const c = resolveGoogleSearchComposer(doc);
    if (c) return [c];
  }
  const platformCandidates = collectCandidates(platform, doc).filter((el) => isWritableEditor(el, { allowSearchFields: platform === 'generic' || platform === 'google' }));
  if (platformCandidates.length) return platformCandidates;
  if (platform !== 'generic') return collectCandidates('generic', doc).filter((el) => isWritableEditor(el, { allowSearchFields: true }));
  return platformCandidates;
}

export function resolveComposerForPlatform(
  platform: PlatformId,
  doc: Document = document,
  preferred?: HTMLElement | null,
): HTMLElement | null {
  const allowSearchFields = platform === 'generic' || platform === 'google';
  const candidates = resolveComposerCandidates(platform, doc);
  if (candidates.length === 0) {
    // Last-resort: keep previously focused valid editor only if it's still a valid editor for this platform class.
    if (preferred && isWritableEditor(preferred, { allowSearchFields }) && isVisibleElement(preferred)) return preferred;
    if (lastFocusedEditor && isWritableEditor(lastFocusedEditor, { allowSearchFields }) && isVisibleElement(lastFocusedEditor)) return lastFocusedEditor;
    return null;
  }
  if (preferred && isWritableEditor(preferred, { allowSearchFields })) {
    const exact = candidates.find((c) => c === preferred || c.contains(preferred) || preferred.contains(c) || isEquivalentEditor(c, preferred));
    if (exact) return exact;
  }
  if (lastFocusedEditor && isWritableEditor(lastFocusedEditor, { allowSearchFields })) {
    const remembered = candidates.find((c) => c === lastFocusedEditor || c.contains(lastFocusedEditor!) || lastFocusedEditor!.contains(c) || isEquivalentEditor(c, lastFocusedEditor));
    if (remembered) return remembered;
  }
  if (candidates.length === 1) return candidates[0] ?? null;

  // Only choose when there is a strong unique best candidate.
  const ranked = candidates.map((c) => ({ c, score: editorScore(c) })).sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const second = ranked[1];
  if (top && (!second || top.score - second.score >= 4) && top.score >= 10) return top.c;
  return null;
}

/**
 * Dedicated Gemini composer resolver.
 * Handles nested editor structures (rich-textarea > contenteditable div).
 */
function resolveGeminiComposer(doc: Document): HTMLElement | null {
  const candidates = new Set<HTMLElement>();
  const allowSearchFields = false;

  // First pass: try platform-specific selectors
  for (const element of Array.from(
    doc.querySelectorAll<HTMLElement>(selectorList("gemini").join(",")),
  )) {
    if (isWritableEditor(element, { allowSearchFields }))
      candidates.add(element);
  }

  // Second pass: if we have nested candidates, collapse them
  const collapsed = collapseNestedEditors(candidates);

  // If still multiple candidates, try to find the most specific one
  if (collapsed.size > 1) {
    // Prefer elements with "Ask Gemini" in aria-label or placeholder
    const prioritized = [...collapsed].filter(
      (el) =>
        /Ask Gemini/i.test(el.getAttribute("aria-label") || "") ||
        /Ask Gemini/i.test(el.getAttribute("placeholder") || ""),
    );
    if (prioritized.length === 1) return prioritized[0] ?? null;

    // Prefer the deepest nested contenteditable (likely the actual text input)
    const contentEditables = [...collapsed].filter(
      (el) =>
        el.isContentEditable || el.getAttribute("contenteditable") === "true",
    );
    if (contentEditables.length === 1) return contentEditables[0] ?? null;
  }

  return collapsed.size === 1 ? [...collapsed][0]! : null;
}

/**
 * Google Search composer resolver.
 * Finds the search input field.
 */
function resolveGoogleSearchComposer(doc: Document): HTMLElement | null {
  const candidates = new Set<HTMLElement>();
  const allowSearchFields = true;

  for (const element of Array.from(
    doc.querySelectorAll<HTMLElement>(selectorList("google").join(",")),
  )) {
    if (isWritableEditor(element, { allowSearchFields }))
      candidates.add(element);
  }

  // Also search for any visible text/search input in a form
  const forms = doc.querySelectorAll("form");
  for (const form of forms) {
    const inputs = form.querySelectorAll(
      'input[type="text"], input[type="search"], input[name="q"], textarea[name="q"], textarea[title="Search"], input[title="Search"]',
    );
    for (const input of inputs) {
      if (isWritableEditor(input, { allowSearchFields }))
        candidates.add(input as HTMLElement);
    }
  }

  const visible = [...candidates].filter(isVisibleElement);
  if (visible.length === 1) return visible[0] ?? null;
  if (visible.length > 1) {
    const ranked = visible.map((c) => ({ c, score: editorScore(c) })).sort((a, b) => b.score - a.score);
    if (ranked[0] && (!ranked[1] || ranked[0].score - ranked[1].score >= 3)) return ranked[0].c;
  }
  return null;
}

export function resolveFileInputForComposer(
  editor: HTMLElement | null,
  platform: PlatformId = "generic",
): HTMLInputElement | null {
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
    gemini: ['input[type="file"]'],
    deepseek: ['input[type="file"]'],
    google: ['input[type="file"]'],
    lovable: ['input[type="file"][multiple]', 'input[type="file"]'],
    generic: ['input[type="file"][multiple]', 'input[type="file"]'],
  };

  const selectors = platformSelectors[platform] || platformSelectors.generic;

  // First try: search within semantic container of the composer
  const container = semanticContainer(editor) || editor.parentElement;
  if (container) {
    for (const selector of selectors) {
      const inputs = Array.from(
        container.querySelectorAll<HTMLInputElement>(selector),
      ).filter(
        (input) =>
          !input.disabled &&
          !input.readOnly &&
          !input.hasAttribute("disabled") &&
          !input.hasAttribute("readonly"),
      );
      if (inputs.length > 0) return inputs[0] ?? null;
    }
  }

  // Second try: search in the entire document for platform-specific file inputs near the composer
  for (const selector of selectors) {
    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>(selector),
    ).filter(
      (input) =>
        !input.disabled &&
        !input.readOnly &&
        !input.hasAttribute("disabled") &&
        !input.hasAttribute("readonly"),
    );
    if (inputs.length > 0) {
      // Prefer inputs that are near the composer
      const composerRect = editor.getBoundingClientRect();
      const nearby = inputs.find((input) => {
        const rect = input.getBoundingClientRect();
        return (
          Math.abs(rect.top - composerRect.top) < 500 ||
          Math.abs(rect.left - composerRect.left) < 500
        );
      });
      return nearby ?? inputs[0] ?? null;
    }
  }

  return null;
}

export function setNativeInputValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(input, value);
}

export function verifyEditorContains(
  editor: HTMLElement,
  text: string,
): boolean {
  if (!text) return false;
  const needle = text;
  const tag = editor.tagName.toLowerCase();
  return (
    tag === "input" || tag === "textarea"
      ? (editor as HTMLInputElement | HTMLTextAreaElement).value
      : editor.innerText || editor.textContent || ""
  ).includes(needle);
}
