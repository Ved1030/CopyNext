import { describe, expect, it } from 'vitest';
import { shouldBlockTransfer } from '@/services/transfer-guard';

describe('transfer destination guard', () => {
  it('blocks when tab id changes', () => {
    expect(shouldBlockTransfer({ expectedTabId: 1, actualTabId: 2, expectedUrl: 'https://claude.ai/chat/1', actualUrl: 'https://claude.ai/chat/2' })).toContain('Active tab changed');
  });
  it('blocks when origin changes', () => {
    expect(shouldBlockTransfer({ expectedTabId: 1, actualTabId: 1, expectedUrl: 'https://claude.ai/chat/1', actualUrl: 'https://chatgpt.com/c/1' })).toContain('Destination site changed');
  });
  it('blocks a different conversation on the same site', () => {
    expect(shouldBlockTransfer({ expectedTabId: 1, actualTabId: 1, expectedUrl: 'https://claude.ai/chat/1', actualUrl: 'https://claude.ai/chat/2' })).toContain('conversation changed');
  });
});
