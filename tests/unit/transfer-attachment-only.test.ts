import { describe, expect, it } from 'vitest';
import { formatTransferText } from '@/services/transfer-format';

describe('transfer formatting regressions', () => {
  it('attachment-only transfer produces no prompt text', () => {
    const items = [{ id: 'i1', content: '', role: 'user', type: 'image', collectionId: 'c', position: 0, createdAt: 0, updatedAt: 0 }];
    const text = formatTransferText(items as any, new Map([['i1', [{ filename: 'a.pdf', mimeType: 'application/pdf', size: 1 }]]]), 'formatted');
    expect(text).toBe('');
  });
});
