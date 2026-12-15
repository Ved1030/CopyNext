import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ capture: vi.fn(), tab: vi.fn(), save: vi.fn() }));
vi.mock('wxt/browser', () => ({ browser: { tabs: { captureVisibleTab: mocks.capture } } }));
vi.mock('@/services/messaging.service', () => ({ getActiveTab: mocks.tab }));
vi.mock('@/services/capture.service', () => ({ saveCaptureToCollection: mocks.save }));
vi.mock('@/services/privacy-consent', () => ({ assertPrivacyConsent: vi.fn().mockResolvedValue(undefined) }));
import { saveScreenshot } from '@/services/screenshot.service';
beforeEach(() => {
  vi.resetAllMocks();
  mocks.tab.mockResolvedValue({ id: 1, windowId: 2, url: 'https://example.com' });
  mocks.capture.mockResolvedValue('data:image/png;base64,iVBORw==');
});
it('saves PNG bytes with an empty prompt body', async () => {
  await saveScreenshot('collection');
  expect(mocks.capture).toHaveBeenCalledWith(2, { format: 'png' });
  expect(mocks.save).toHaveBeenCalledWith('collection', expect.objectContaining({ type: 'screenshot', content: '', attachments: [expect.objectContaining({ mimeType: 'image/png', dataBase64: 'iVBORw==', size: 4 })] }));
});
it('does not save when the tab changes', async () => {
  mocks.tab.mockResolvedValueOnce({ id: 1, windowId: 2, url: 'https://example.com' }).mockResolvedValueOnce({ id: 3 });
  await expect(saveScreenshot('collection')).rejects.toThrow('changed');
  expect(mocks.save).not.toHaveBeenCalled();
});
