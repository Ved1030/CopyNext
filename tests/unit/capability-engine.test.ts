import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { detectDestinationCapabilities, resolveFileInputsForComposer } from '@/adapters/capability-engine';
import { attachFilesWithCapabilities } from '@/adapters/attachment-engine';

function documentFrom(body: string) {
  return parseHTML(`<!doctype html><html><body>${body}</body></html>`).document as unknown as Document;
}

describe('capability based generic attachments', () => {
  it('detects a standard unknown-host composer and hidden multi-file input', () => {
    const doc = documentFrom('<form><textarea aria-label="Message"></textarea><input id="avatar" type="file" accept="image/*"><input id="upload" type="file" accept="image/*,application/pdf" multiple hidden><button aria-label="Attach files">+</button></form>');
    const caps = detectDestinationCapabilities('generic', doc);
    expect(caps.writableText).toBe(true);
    expect(caps.fileInputs.map((input) => input.id)).toContain('upload');
    expect(caps.attachmentControls).toHaveLength(1);
    expect(caps.acceptsMultiple).toBe(true);
  });

  it('chooses an input whose accept list supports the selected document', () => {
    const doc = documentFrom('<form><textarea aria-label="Message"></textarea><input id="images" type="file" accept="image/*"><input id="docs" type="file" accept="application/pdf" multiple></form>');
    const editor = doc.querySelector('textarea') as HTMLTextAreaElement;
    const inputs = resolveFileInputsForComposer(editor, [new File(['pdf'], 'a.pdf', { type: 'application/pdf' })], doc);
    expect(inputs.map((input) => input.id)).toContain('docs');
    expect(inputs.map((input) => input.id)).not.toContain('images');
  });

  it('preserves binary bytes and existing files through the shared input strategy', async () => {
    const doc = documentFrom('<form><textarea aria-label="Message"></textarea><input id="upload" type="file" multiple><span id="ack"></span></form>');
    const editor = doc.querySelector('textarea') as HTMLTextAreaElement;
    const input = doc.querySelector('#upload') as HTMLInputElement;
    input.addEventListener('input', () => doc.querySelector('#ack')?.setAttribute('data-filename', 'image.png'));
    const existing = new File([new Uint8Array([1, 2])], 'existing.png', { type: 'image/png' });
    if (typeof DataTransfer === 'function') { const original = new DataTransfer(); original.items.add(existing); input.files = original.files; }
    else Object.defineProperty(input, 'files', { configurable: true, value: [existing] });
    const result = await attachFilesWithCapabilities(editor, [new File([new Uint8Array([137, 80, 78, 71])], 'image.png', { type: 'image/png' })], doc);
    expect(result.ok).toBe(true);
    expect(result.preserved).toBe(1);
    expect(Array.from(input.files || []).map((file) => file.name)).toEqual(['existing.png', 'image.png']);
    expect([...new Uint8Array(await input.files![1]!.arrayBuffer())]).toEqual([137, 80, 78, 71]);
  });

  it('reports an accurate manual fallback when only an unrelated upload exists', async () => {
    const doc = documentFrom('<textarea aria-label="Message"></textarea><input id="profile" type="file" aria-label="Profile photo">');
    const editor = doc.querySelector('textarea') as HTMLTextAreaElement;
    const result = await attachFilesWithCapabilities(editor, [new File(['pdf'], 'a.pdf', { type: 'application/pdf' })], doc);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('No composer-associated upload mechanism');
  });
});
