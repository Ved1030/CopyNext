import { describe, expect, it } from 'vitest';
import { normalizeExtractedConversation, elementToMarkdown } from '@/adapters/conversation-extractor';
import type { ExtractedConversationMessage } from '@/types';

describe('conversation extractor utils', () => {
  it('dedupes and marks partial when warnings indicate visible-only capture', () => {
    const msgs: ExtractedConversationMessage[] = [
      { id: '1', role: 'user', content: 'Hi', markdown: 'Hi', sourcePlatform: 'chatgpt', sourceUrl: 'https://chatgpt.com/c/1', position: 0, attachments: [] },
      { id: '1', role: 'user', content: 'Hi', markdown: 'Hi', sourcePlatform: 'chatgpt', sourceUrl: 'https://chatgpt.com/c/1', position: 1, attachments: [] },
    ];
    const res = normalizeExtractedConversation('chatgpt', 'https://chatgpt.com/c/1', 'T', msgs, ['Only messages currently rendered in the accessible DOM were captured.']);
    expect(res.messages).toHaveLength(1);
    expect(res.partial).toBe(true);
  });

  it('marks missing conversation as not ok', () => {
    const res = normalizeExtractedConversation('chatgpt', 'https://chatgpt.com/c/1', 'T', [], []);
    expect(res.ok).toBe(false);
  });
});
