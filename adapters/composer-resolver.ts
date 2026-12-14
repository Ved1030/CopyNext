import type { PlatformId } from "@/types";

const responseSelector = [
  "[data-chatgpt-assistant-response]",
  "[data-response-body]",
  '[data-markdown-text-style="assistant-message"]',
  '[data-turn-response="answer"]',
  '[data-message-author-role="user"]',
  '[data-testid*="message-content" i]',
].join(",");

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

  // Exclude search-related fields only for AI platforms (when allowSearchFields is false)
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
  if (style && element.getClientRects().length === 0) return false;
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
    if (
      tag === "input" &&
      !["text", "search", "url", ""].includes((input as HTMLInputElement).type)
    )
      return false;
  }
  if (
    element.getAttribute("contenteditable") === "false" ||
    element.getAttribute("aria-readonly") === "true"
  )
    return false;
  if (isInsideMessageResponse(element)) return false;
  return (
    element.isContentEditable ||
    element.getAttribute("contenteditable") === "true" ||
    tag === "textarea" ||
    tag === "input" ||
    element.getAttribute("role") === "textbox"
  );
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

export function resolveComposerForPlatform(
  platform: PlatformId,
  doc: Document = document,
): HTMLElement | null {
  const allowSearchFields = platform === "generic" || platform === "google";

  // Platform-specific resolution logic
  switch (platform) {
    case "gemini":
      return resolveGeminiComposer(doc);
    case "google":
      return resolveGoogleSearchComposer(doc);
    default: {
      const candidates = new Set<HTMLElement>();
      for (const element of Array.from(
        doc.querySelectorAll<HTMLElement>(selectorList(platform).join(",")),
      )) {
        if (isWritableEditor(element, { allowSearchFields }))
          candidates.add(element);
      }
      // An arbitrary score must never break a tie between unrelated editors.
      return candidates.size === 1 ? [...candidates][0]! : null;
    }
  }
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
      'input[type="text"], input[type="search"], input[name="q"], textarea[name="q"]',
    );
    for (const input of inputs) {
      if (isWritableEditor(input, { allowSearchFields }))
        candidates.add(input as HTMLElement);
    }
  }

  return candidates.size === 1 ? [...candidates][0]! : null;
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
