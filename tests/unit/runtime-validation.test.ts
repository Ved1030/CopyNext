import { describe, expect, it } from 'vitest';
import { isExtensionPageSender, isExtensionSender, validateContentMessage } from '@/services/runtime-validation';
import { createSelectionConverter } from '@/utils/selection-markdown';
import { readBlobWithinLimit } from '@/utils/limited-response';

describe('runtime message security validation', () => {
  it('rejects unknown and malformed privileged content messages', () => {
    expect(validateContentMessage({ type: 'UNKNOWN' })).toMatchObject({ ok: false });
    expect(validateContentMessage({ type: 'CAPTURE_FILE', payload: { url: 'javascript:alert(1)' } })).toMatchObject({ ok: false });
    expect(validateContentMessage({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'op', text: '', mode: 'append', attachments: [{ filename: 'x.pdf', mimeType: 'application/pdf', dataBase64: 'not-base64' }] } })).toMatchObject({ ok: false });
  });

  it('accepts bounded synthetic transfers and rejects oversized text', () => {
    expect(validateContentMessage({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'op', text: 'safe', mode: 'append', attachments: [{ attachmentId: 'att-1', filename: 'x.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERg==' }] } })).toEqual({ ok: true });
    expect(validateContentMessage({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'op', text: 'x'.repeat(1_000_001), mode: 'append', attachments: [] } })).toMatchObject({ ok: false });
  });

  it('accepts only messages originating from this extension', () => {
    expect(isExtensionSender({ id: 'cliprelay' }, 'cliprelay')).toBe(true);
    expect(isExtensionSender({ id: 'other-extension' }, 'cliprelay')).toBe(false);
    expect(isExtensionPageSender({ id: 'cliprelay', url: 'chrome-extension://cliprelay/sidepanel.html' }, 'cliprelay', 'chrome-extension://cliprelay/')).toBe(true);
    expect(isExtensionPageSender({ id: 'cliprelay', url: 'https://example.test/' }, 'cliprelay', 'chrome-extension://cliprelay/')).toBe(false);
  });

  it('does not preserve executable HTML from captured selections', () => {
    const markdown = createSelectionConverter().turndown('<p>safe</p><script>window.__unexpected = true</script><img src="x" onerror="window.__unexpected = true">');
    expect(markdown).not.toContain('<script');
    expect(markdown).not.toContain('onerror');
  });

  it('stops streaming asset responses before they exceed the byte bound', async () => {
    const response = new Response(new Blob(['1234567890']));
    await expect(readBlobWithinLimit(response, 5)).resolves.toBeNull();
    const safe = await readBlobWithinLimit(new Response(new Blob(['12345'])), 5);
    expect(await safe?.text()).toBe('12345');
  });
});
