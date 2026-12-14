import { describe, expect, it } from 'vitest';
import { formatTransferText } from '@/services/transfer-format';

const items = [
  { id: '1', type: 'text' as const, content: 'Hello', role: 'user' as const, sourceTitle: 'ChatGPT', sourceUrl: 'https://chatgpt.com/c/1', createdAt: 0, updatedAt: 0, collectionId: 'c', position: 0 },
  { id: '2', type: 'image' as const, content: '', role: 'assistant' as const, sourceTitle: 'ChatGPT', sourceUrl: 'https://chatgpt.com/c/1', createdAt: 0, updatedAt: 0, collectionId: 'c', position: 1 },
];

describe('transfer formatting', () => {
  it('omits source metadata by default and skips attachment-only text', () => {
    const text = formatTransferText(items as any, new Map([['2', [{ filename: 'shot.png', mimeType: 'image/png', size: 10 }]]]), 'formatted');
    expect(text).not.toContain('[USER]');
    expect(text).toContain('Hello');
    expect(text).not.toContain('Source:');
    expect(text).not.toContain('URL:');
    expect(text).not.toContain('shot.png');
  });

  it('includes metadata only when enabled', () => {
    const text = formatTransferText(items.slice(0,1) as any, new Map(), 'formatted', { includeSourceTitle: true, includeSourceUrl: true, includeMessageRoles: true });
    expect(text).toContain('Source: ChatGPT');
    expect(text).toContain('URL: https://chatgpt.com/c/1');
  });

  it('preserves original text and custom instruction', () => {
    const text = formatTransferText([{ ...items[0], content: 'const x = 1;\nconsole.log(x);' }] as any, new Map(), 'original', { customContextInstruction: 'Context from previous work:' });
    expect(text.startsWith('Context from previous work:')).toBe(true);
    expect(text).toContain('const x = 1;');
  });

  it('does not turn legacy file display names into prompt text', () => {
    const legacyFile = { ...items[0], id: 'file', type: 'file', content: 'Non_Parametric_Tests_Viva.pdf' };
    const text = formatTransferText([legacyFile] as any, new Map([['file', [{ filename: 'Non_Parametric_Tests_Viva.pdf', mimeType: 'application/pdf', size: 10 }]]]), 'formatted');
    expect(text).toBe('');
  });

  it('preserves an authored caption on an attached file', () => {
    const item = { ...items[0], id: 'file', type: 'file', content: 'Use this PDF as the test fixture.' };
    const text = formatTransferText([item] as any, new Map([['file', [{ filename: 'fixture.pdf', mimeType: 'application/pdf', size: 10 }]]]), 'original');
    expect(text).toBe('Use this PDF as the test fixture.');
  });
});
