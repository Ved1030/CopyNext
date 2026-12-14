import { beforeEach, expect, it, vi } from 'vitest';
const save = vi.hoisted(() => ({ text: vi.fn(), files: vi.fn() }));
vi.mock('@/services/capture.service', () => ({ saveCaptureToCollection: save.text, saveFilesToCollection: save.files }));
import { saveClipboard } from '@/services/clipboard.service';
beforeEach(() => vi.clearAllMocks());
it('prefers formatted clipboard text without saving duplicate plain text', async () => {
  await saveClipboard('c', [{ presentationStyle: 'unspecified', types: ['text/html', 'text/plain'], getType: async (type: string) => new Blob([type === 'text/html' ? '<h2>Heading</h2><p><a href="https://example.com">Link</a></p>' : 'Heading Link'], { type }) } as ClipboardItem]);
  expect(save.text).toHaveBeenCalledTimes(1);
  expect(save.text).toHaveBeenCalledWith('c', { type: 'markdown', content: '## Heading\n\n[Link](https://example.com)' });
});
it('keeps clipboard image bytes and MIME type', async () => {
  await saveClipboard('c', [{ presentationStyle: 'unspecified', types: ['image/png'], getType: async () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }) } as ClipboardItem]);
  const file = save.files.mock.calls[0]![1][0] as File;
  expect(file.type).toBe('image/png');
  expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([137, 80, 78, 71]);
  expect(save.text).not.toHaveBeenCalled();
});
