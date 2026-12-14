import { describe, expect, it } from 'vitest';
import { withTimeout } from '@/services/transfer.service';

describe('transfer lifecycle', () => {
  it('rejects a stalled content-script request within the configured bound', async () => {
    await expect(withTimeout(new Promise(() => undefined), 5, 'bounded timeout')).rejects.toThrow('bounded timeout');
  });

  it('does not retry or hide a rejected request', async () => {
    await expect(withTimeout(Promise.reject(new Error('content script disconnected')), 100)).rejects.toThrow('content script disconnected');
  });
});
