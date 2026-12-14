const MESSAGE_SELECTOR = '[data-chatgpt-assistant-response], [data-turn-response="answer"], [data-message-author-role="user"]';
const OWNED_SELECTOR = '[data-copynext-owned="true"], [data-copynext-message-action="true"]';

export const MAX_MESSAGE_ACTION_BATCH = 32;

function isElement(node: Node | null): node is Element {
  return !!node && node.nodeType === 1;
}

export function isCopyNextOwnedNode(node: Node | null): boolean {
  return isElement(node) && (!!node.closest(OWNED_SELECTOR) || node.hasAttribute('data-copynext-owned'));
}

function isMessageContainer(element: Element | null): element is HTMLElement {
  return isElement(element) && element.matches(MESSAGE_SELECTOR);
}

function addCandidate(out: Set<HTMLElement>, element: Element | null) {
  if (!isMessageContainer(element) || isCopyNextOwnedNode(element)) return;
  const nestedAssistant = element.matches('[data-chatgpt-assistant-response], [data-turn-response="answer"]')
    && !!element.parentElement?.closest('[data-chatgpt-assistant-response], [data-turn-response="answer"]');
  if (!nestedAssistant) out.add(element);
}

/** Finds only message roots affected by a mutation; never scans the whole document. */
export function collectAffectedMessageContainers(nodes: Iterable<Node>): HTMLElement[] {
  const out = new Set<HTMLElement>();
  for (const node of nodes) {
    if (isCopyNextOwnedNode(node)) continue;
    if (isElement(node)) {
      addCandidate(out, node);
      node.querySelectorAll<HTMLElement>(MESSAGE_SELECTOR).forEach((candidate) => addCandidate(out, candidate));
      addCandidate(out, node.closest(MESSAGE_SELECTOR));
    } else {
      addCandidate(out, node.parentElement?.closest(MESSAGE_SELECTOR) ?? null);
    }
  }
  return Array.from(out).slice(0, MAX_MESSAGE_ACTION_BATCH);
}

export function collectInitialMessageContainers(root: ParentNode): HTMLElement[] {
  const out = new Set<HTMLElement>();
  root.querySelectorAll<HTMLElement>(MESSAGE_SELECTOR).forEach((candidate) => addCandidate(out, candidate));
  return Array.from(out).slice(0, MAX_MESSAGE_ACTION_BATCH);
}

export function isMessageActionInstalled(node: HTMLElement): boolean {
  return node.dataset.copynextActionInstalled === 'true';
}
