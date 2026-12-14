import type { ExtractedConversationMessage } from '@/types';
import { collectMessageAttachments, elementToMarkdown, normalizeExtractedConversation, normalizeRole } from './conversation-extractor';

export function extractClaudeConversation(doc: Document = document) {
  const warnings: string[] = [];
  const nodes = Array.from(doc.querySelectorAll<HTMLElement>('[data-testid*="message"], [data-test-render-count], .font-claude-message, .font-user-message'));
  const messages: ExtractedConversationMessage[] = [];
  for (const node of nodes) {
    const roleHint = node.getAttribute('data-testid') || node.className || '';
    const role = normalizeRole(
      /user|human/i.test(roleHint) ? 'user' : /assistant|claude|ai/i.test(roleHint) ? 'assistant' : ''
    );
    const contentRoot = (node.querySelector('.font-claude-message, .font-user-message, [data-testid*="message-content"], .whitespace-pre-wrap') as HTMLElement | null) || node;
    const markdown = elementToMarkdown(contentRoot);
    const attachments = collectMessageAttachments(contentRoot, location.href);
    if (!markdown && attachments.length === 0) continue;
    const inferredRole = role !== 'unknown' ? role : (node.className.includes('font-user-message') ? 'user' : 'assistant');
    messages.push({
      id: node.id || `claude_local_${messages.length}_${markdown.slice(0, 24).replace(/\s+/g, '_')}`,
      role: inferredRole,
      content: (contentRoot.innerText || contentRoot.textContent || '').trim(),
      markdown,
      sourcePlatform: 'claude',
      sourceUrl: location.href,
      position: messages.length,
      attachments,
      warnings: attachments.length ? ['Attachment bytes may require a separate authenticated fetch and may not be accessible.'] : undefined,
    });
  }
  if (messages.length === 0) warnings.push('No Claude messages detected. The page may not be a conversation, or selectors need verification.');
  if (messages.some((m) => m.id.startsWith('claude_local_'))) warnings.push('Some Claude message IDs were generated locally because stable IDs were not exposed.');
  warnings.push('Only messages currently rendered in the accessible DOM were captured.');
  return normalizeExtractedConversation('claude', location.href, document.title, messages, warnings);
}
