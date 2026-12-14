import type { ExtractedConversationMessage } from '@/types';
import { collectMessageAttachments, elementToMarkdown, normalizeExtractedConversation, normalizeRole } from './conversation-extractor';

type OrderedMessage = { message: ExtractedConversationMessage; order: number };

function pickTextRoot(node: HTMLElement): HTMLElement {
  return (node.querySelector('[data-response-body]') as HTMLElement | null)
    || (node.querySelector('[data-markdown-text-style="assistant-message"]') as HTMLElement | null)
    || (node.querySelector('.markdown, .whitespace-pre-wrap') as HTMLElement | null)
    || node;
}

function cleanMarkdown(markdown: string): string {
  return markdown
    .replace(/^(Copy code|Copy|Edit|Regenerate|Good response|Bad response)\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getMessageId(node: HTMLElement, role: string, index: number): string {
  return node.getAttribute('data-chatgpt-selection-message-id')
    || node.getAttribute('data-dil-message-id')
    || node.getAttribute('data-dil-source-message-id')
    || node.getAttribute('data-message-id')
    || node.querySelector('[data-message-id]')?.getAttribute('data-message-id')
    || node.querySelector('[data-chatgpt-selection-message-id]')?.getAttribute('data-chatgpt-selection-message-id')
    || node.getAttribute('data-content-search-unit-key')
    || node.id
    || `chatgpt_${role}_${index}_${cleanMarkdown(elementToMarkdown(node)).slice(0, 32).replace(/\s+/g, '_')}`;
}

function isInsideComposerOrNav(node: HTMLElement): boolean {
  return !!node.closest('form, nav, aside, footer, [role="navigation"], [data-testid*="composer"], textarea');
}

function extractLegacy(doc: Document, sourceUrl: string): OrderedMessage[] {
  const nodes = Array.from(doc.querySelectorAll<HTMLElement>('[data-message-author-role], [data-message-id]'));
  const candidates = nodes.length
    ? nodes
    : Array.from(doc.querySelectorAll<HTMLElement>('main article, main [data-testid*="conversation-turn"]'));
  const messages: OrderedMessage[] = [];
  for (const node of candidates) {
    if (isInsideComposerOrNav(node)) continue;
    if (node.closest('[data-chatgpt-assistant-response]')) continue;
    // Do not let the legacy fallback re-classify current transcript containers as assistant messages.
    if (node.closest('[data-turn-key], [data-turn-transcript], [data-turn-response]')) continue;
    const roleAttr = node.getAttribute('data-message-author-role')
      || node.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role')
      || node.getAttribute('data-turn')
      || '';
    const role = normalizeRole(roleAttr || (node.textContent?.toLowerCase().includes('chatgpt') ? 'assistant' : ''));
    const contentRoot = (node.querySelector('.markdown, [data-message-author-role] .markdown, .whitespace-pre-wrap') as HTMLElement | null) || node;
    const markdown = cleanMarkdown(elementToMarkdown(contentRoot));
    const attachments = collectMessageAttachments(contentRoot, sourceUrl);
    if (!markdown && attachments.length === 0) continue;
    messages.push({
      order: getDomOrder(node),
      message: {
        id: getMessageId(node, role, messages.length),
        role: role === 'unknown' ? (markdown ? 'assistant' : 'unknown') : role,
        content: (contentRoot.innerText || contentRoot.textContent || '').trim(),
        markdown,
        sourcePlatform: 'chatgpt',
        sourceUrl,
        position: messages.length,
        attachments,
        warnings: attachments.length ? ['Attachment original bytes may be unavailable without an authenticated browser fetch.'] : undefined,
      },
    });
  }
  return messages;
}

function getDomOrder(el: Element): number {
  let n = 0;
  const doc = el.ownerDocument;
  if (!doc) return Number.MAX_SAFE_INTEGER;
  const walker = doc.createTreeWalker(doc.documentElement || doc, 1);
  while (walker.nextNode()) {
    n++;
    if (walker.currentNode === el) return n;
  }
  return Number.MAX_SAFE_INTEGER;
}

/** Extract one recognized message only; used by the in-page Save to CopyNext action. */
export function extractChatGPTMessage(node: HTMLElement, sourceUrl = typeof location !== 'undefined' ? location.href : '', index = 0): ExtractedConversationMessage | null {
  const assistant = node.matches('[data-chatgpt-assistant-response], [data-turn-response="answer"]') || !!node.querySelector('[data-chatgpt-assistant-response], [data-turn-response="answer"]');
  const roleHint = [node.getAttribute('data-message-author-role') || '', node.getAttribute('data-role') || '', node.getAttribute('data-turn') || '', node.getAttribute('data-transcript-key') || '', ...Array.from(node.querySelectorAll<HTMLElement>('[data-message-author-role], [data-role], [data-turn-response], [data-transcript-key]')).map((el) => `${el.getAttribute('data-message-author-role') || ''} ${el.getAttribute('data-role') || ''} ${el.getAttribute('data-turn-response') || ''} ${el.getAttribute('data-transcript-key') || ''}`)].join(' ');
  const role = assistant ? 'assistant' : normalizeRole(roleHint);
  if (role !== 'assistant' && role !== 'user') return null;
  const contentRoot = assistant ? pickTextRoot(node) : (node.querySelector('.whitespace-pre-wrap, [data-message-content], [data-markdown-text-style]') as HTMLElement | null) || node;
  const markdown = cleanMarkdown(elementToMarkdown(contentRoot));
  const attachments = collectMessageAttachments(contentRoot, sourceUrl);
  if (!markdown && attachments.length === 0) return null;
  return { id: getMessageId(node, role, index), role, content: (contentRoot.innerText || contentRoot.textContent || '').trim(), markdown, sourcePlatform: 'chatgpt', sourceUrl, position: index, attachments };
}

function extractCurrent(doc: Document, sourceUrl: string): OrderedMessage[] {
  const messages: OrderedMessage[] = [];
  const assistantNodes = Array.from(doc.querySelectorAll<HTMLElement>('[data-chatgpt-assistant-response], [data-turn-response="answer"]'));

  for (const node of assistantNodes) {
    if (isInsideComposerOrNav(node)) continue;
    if (assistantNodes.some((other) => other !== node && other.contains(node))) continue;

    const contentRoot = pickTextRoot(node);
    const markdown = cleanMarkdown(elementToMarkdown(contentRoot));
    const attachments = collectMessageAttachments(contentRoot, sourceUrl);
    if (!markdown && attachments.length === 0) continue;

    messages.push({
      order: getDomOrder(node),
      message: {
        id: getMessageId(node, 'assistant', messages.length),
        role: 'assistant',
        content: (contentRoot.innerText || contentRoot.textContent || '').trim(),
        markdown,
        sourcePlatform: 'chatgpt',
        sourceUrl,
        position: messages.length,
        attachments,
        warnings: attachments.length ? ['Attachment original bytes may be unavailable without an authenticated browser fetch.'] : undefined,
      },
    });
  }

  const userNodes = Array.from(doc.querySelectorAll<HTMLElement>('[data-message-author-role="user"]'));
  for (const node of userNodes) {
    if (isInsideComposerOrNav(node)) continue;
    if (node.closest('[data-chatgpt-assistant-response]')) continue;
    if (userNodes.some((other) => other !== node && other.contains(node))) continue;
    const contentRoot = (node.querySelector('.whitespace-pre-wrap, [data-message-content]') as HTMLElement | null) || node;
    const markdown = cleanMarkdown(elementToMarkdown(contentRoot));
    const attachments = collectMessageAttachments(contentRoot, sourceUrl);
    if (!markdown && attachments.length === 0) continue;
    messages.push({
      order: getDomOrder(node),
      message: {
        id: getMessageId(node, 'user', messages.length),
        role: 'user',
        content: (contentRoot.innerText || contentRoot.textContent || '').trim(),
        markdown,
        sourcePlatform: 'chatgpt',
        sourceUrl,
        position: messages.length,
        attachments,
      },
    });
  }

  // Conservative user-turn detection for the current transcript layout. A turn is only treated as a
  // user message when a confirmed transcript/turn attribute carries an explicit user/human hint.
  // No heuristic "everything that is not assistant" classification.
  const turns = Array.from(doc.querySelectorAll<HTMLElement>('[data-turn-key]'));
  for (const turn of turns) {
    if (isInsideComposerOrNav(turn)) continue;
    if (turn.querySelector('[data-chatgpt-assistant-response], [data-turn-response="answer"]')) continue;
    if (turn.querySelector('[data-message-author-role="user"]')) continue;
    const roleHint = [
      turn.getAttribute('data-turn') || '',
      turn.getAttribute('data-message-author-role') || '',
      ...Array.from(turn.querySelectorAll<HTMLElement>('[data-transcript-key], [data-turn-response], [data-message-author-role], [data-role]'))
        .map((el) => `${el.getAttribute('data-transcript-key') || ''} ${el.getAttribute('data-turn-response') || ''} ${el.getAttribute('data-message-author-role') || ''} ${el.getAttribute('data-role') || ''}`),
    ].join(' ');
    const role = normalizeRole(roleHint);
    if (role !== 'user') continue;
    const transcript = turn.querySelector<HTMLElement>('[data-turn-transcript]') || turn;
    if (transcript.querySelector('[data-chatgpt-assistant-response], [data-turn-response="answer"]')) continue;
    const contentRoot = (transcript.querySelector('[data-message-content], .whitespace-pre-wrap, [data-markdown-text-style]') as HTMLElement | null) || transcript;
    const markdown = cleanMarkdown(elementToMarkdown(contentRoot));
    const attachments = collectMessageAttachments(contentRoot, sourceUrl);
    if (!markdown && attachments.length === 0) continue;
    messages.push({
      order: getDomOrder(turn),
      message: {
        id: getMessageId(turn, 'user', messages.length),
        role: 'user',
        content: (contentRoot.innerText || contentRoot.textContent || '').trim(),
        markdown,
        sourcePlatform: 'chatgpt',
        sourceUrl,
        position: messages.length,
        attachments,
      },
    });
  }


  messages.sort((a, b) => a.order - b.order || a.message.position - b.message.position);
  return messages;
}

export function extractChatGPTConversation(doc: Document = document, sourceUrl = typeof location !== 'undefined' ? location.href : '') {
  const warnings: string[] = [];
  const combined = [...extractLegacy(doc, sourceUrl), ...extractCurrent(doc, sourceUrl)]
    .sort((a, b) => a.order - b.order);
  const seen = new Set<string>();
  const ordered: ExtractedConversationMessage[] = [];
  for (const { message } of combined) {
    if (message.id && seen.has(message.id)) continue;
    if (message.id) seen.add(message.id);
    ordered.push({ ...message, position: ordered.length });
  }

  if (doc.querySelector('[data-virtualized-turn]')) {
    warnings.push('ChatGPT uses virtualized turns; only messages currently mounted in the DOM were captured (partial capture possible).');
  } else {
    warnings.push('Only messages currently rendered in the accessible DOM were captured.');
  }
  const assistantCount = ordered.filter((m) => m.role === 'assistant').length;
  const userCount = ordered.filter((m) => m.role === 'user').length;
  if (ordered.length > 0 && userCount === 0) {
    warnings.push('User message DOM markers were not confirmed for this ChatGPT layout; user messages may be missing. Assistant messages were extracted using current semantic attributes.');
  }
  if (ordered.some((m) => m.attachments.length > 0)) warnings.push('Attachment references were detected; original bytes may require a separate authenticated fetch.');
  if (ordered.length === 0) {
    warnings.push('No ChatGPT messages detected. The page may still be loading, use an unsupported layout, or messages may not be mounted.');
  }
  if (assistantCount === 0 && ordered.length > 0) warnings.push('No assistant messages detected by known selectors.');
  return normalizeExtractedConversation('chatgpt', sourceUrl, doc.title || undefined, ordered, warnings);
}
