import { beforeEach, describe, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({
  tabs: { sendMessage: vi.fn(), get: vi.fn() },
  scripting: { executeScript: vi.fn() },
  runtime: { getManifest: () => ({ content_scripts: [{ js: ['content-scripts/content.js'] }] }) },
}));
vi.mock('wxt/browser', () => ({ browser: api }));
import { ensureContentConnection } from '@/services/connection';
beforeEach(() => {
  vi.resetAllMocks();
  api.tabs.get.mockResolvedValue({ id: 1, url: 'https://example.com/' });
  api.scripting.executeScript.mockResolvedValue([]);
});
describe('connection recovery', () => {
  it('rejects missing tabs without injecting', async () => {
    api.tabs.get.mockRejectedValue(new Error('No tab'));
    api.tabs.sendMessage.mockRejectedValue(new Error('Receiving end does not exist.'));
    await expect(ensureContentConnection(9)).rejects.toThrow('closed or is unavailable');
    expect(api.scripting.executeScript).not.toHaveBeenCalled();
  });
  it('does not inject when the versioned handshake succeeds', async () => {
    api.tabs.sendMessage.mockResolvedValue({ ok: true, protocol: 2 });
    await ensureContentConnection(1);
    expect(api.scripting.executeScript).not.toHaveBeenCalled();
  });
  it('recovers a missing listener once for simultaneous callers', async () => {
    api.tabs.sendMessage.mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.')).mockResolvedValue({ ok: true, protocol: 2 });
    await Promise.all([ensureContentConnection(2), ensureContentConnection(2)]);
    expect(api.scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(api.tabs.sendMessage).toHaveBeenCalledTimes(2);
  });
  it('attempts one recovery injection on timeout then fails if still unresponsive', async () => {
    api.tabs.sendMessage.mockRejectedValue(new Error('Connection timed out'));
    await expect(ensureContentConnection(3)).rejects.toThrow('timed out');
    expect(api.scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(api.tabs.sendMessage).toHaveBeenCalledTimes(2);
  });
  it('reports a failed reinjection without looping', async () => {
    api.tabs.sendMessage.mockRejectedValue(new Error('Receiving end does not exist.'));
    await expect(ensureContentConnection(4)).rejects.toThrow();
    expect(api.scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(api.tabs.sendMessage).toHaveBeenCalledTimes(2);
  });
});
