import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { detectDestinationCapabilities, resolveFileInputsForComposer, waitForDynamicFileInput } from '@/adapters/capability-engine';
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

  it('keeps a Claude-like hidden portal input eligible when the attachment control is composer-associated', () => {
    const doc = documentFrom('<div><div contenteditable="true" aria-label="Message"></div><button aria-label="Attach files">+</button></div><input id="claude-upload" type="file" accept="application/pdf" hidden><input id="avatar" type="file" accept="image/*" aria-label="Profile photo">');
    const editor = doc.querySelector('[contenteditable]') as HTMLElement;
    const inputs = resolveFileInputsForComposer(editor, [new File(['pdf'], 'report.pdf', { type: 'application/pdf' })], doc);
    expect(inputs.map((input) => input.id)).toContain('claude-upload');
    expect(inputs.map((input) => input.id)).not.toContain('avatar');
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
    input.addEventListener('change', () => doc.querySelector('#ack')?.setAttribute('data-filename', 'image.png'));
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

  it('uses a destination-targeted file paste when no input or drop zone exists', async () => {
    const doc = documentFrom('<div id="composer" contenteditable="true" aria-label="Message"></div>');
    const editor = doc.querySelector('#composer') as HTMLElement;
    const page = doc.defaultView as any;
    const previous = { DataTransfer: (globalThis as any).DataTransfer, ClipboardEvent: (globalThis as any).ClipboardEvent };
    class TestDataTransfer { items = { files: [] as File[], add: (file: File) => { this.items.files.push(file); } }; }
    class TestClipboardEvent extends page.Event { clipboardData: TestDataTransfer; constructor(type: string, init: any) { super(type, init); this.clipboardData = init.clipboardData; } }
    (globalThis as any).DataTransfer = TestDataTransfer;
    (globalThis as any).ClipboardEvent = TestClipboardEvent;
    editor.addEventListener('paste', () => { const card = doc.createElement('div'); card.setAttribute('data-filename', 'image.png'); doc.body.appendChild(card); });
    try {
      const result = await attachFilesWithCapabilities(editor, [new File(['image'], 'image.png', { type: 'image/png' })], doc);
      expect(result.ok).toBe(true);
      expect(result.attempts[0]?.status).toBe('verified');
    } finally {
      (globalThis as any).DataTransfer = previous.DataTransfer;
      (globalThis as any).ClipboardEvent = previous.ClipboardEvent;
    }
  });

  it('discovers a hidden file input mounted by an attachment control', async () => {
    const doc = documentFrom('<form><textarea aria-label="Message"></textarea><button id="attach" aria-label="Attach files">+</button></form>');
    const editor = doc.querySelector('textarea') as HTMLElement;
    const page = doc.defaultView as any;
    const control = doc.querySelector('#attach')!;
    control.addEventListener('click', () => { const input = doc.createElement('input'); input.type = 'file'; input.accept = 'application/pdf'; input.hidden = true; doc.body.appendChild(input); });
    const previous = { MutationObserver: (globalThis as any).MutationObserver, MouseEvent: (globalThis as any).MouseEvent };
    class TestMutationObserver { constructor(private readonly callback: MutationCallback) {} observe() { setTimeout(() => this.callback([], this as unknown as MutationObserver), 0); } disconnect() {} }
    (globalThis as any).MutationObserver = TestMutationObserver;
    (globalThis as any).MouseEvent = page.MouseEvent;
    try {
      const inputs = await waitForDynamicFileInput(editor, doc, [new File(['pdf'], 'report.pdf', { type: 'application/pdf' })], 250);
      expect(inputs).toHaveLength(1);
      expect(inputs[0]?.accept).toBe('application/pdf');
    } finally {
      (globalThis as any).MutationObserver = previous.MutationObserver;
      (globalThis as any).MouseEvent = previous.MouseEvent;
    }
  });

  it('uses a verified composer-associated drop zone when no file input exists', async () => {
    const doc = documentFrom('<div id="composer" contenteditable="true" aria-label="Message"><div id="drop" data-dropzone="true"></div></div>');
    const editor = doc.querySelector('#composer') as HTMLElement;
    const drop = doc.querySelector('#drop')!;
    const page = doc.defaultView as any;
    const previous = { DataTransfer: (globalThis as any).DataTransfer, DragEvent: (globalThis as any).DragEvent };
    class TestDataTransfer { items = { files: [] as File[], add: (file: File) => { this.items.files.push(file); } }; }
    class TestDragEvent extends page.Event { dataTransfer: TestDataTransfer; constructor(type: string, init: any) { super(type, init); this.dataTransfer = init.dataTransfer; } }
    (globalThis as any).DataTransfer = TestDataTransfer;
    (globalThis as any).DragEvent = TestDragEvent;
    drop.addEventListener('drop', () => { const card = doc.createElement('div'); card.setAttribute('data-filename', 'report.pdf'); doc.body.appendChild(card); });
    try {
      const result = await attachFilesWithCapabilities(editor, [new File(['pdf'], 'report.pdf', { type: 'application/pdf' })], doc);
      expect(result.ok).toBe(true);
      expect(result.attempts[0]?.status).toBe('verified');
    } finally {
      (globalThis as any).DataTransfer = previous.DataTransfer;
      (globalThis as any).DragEvent = previous.DragEvent;
    }
  });

  it('dispatches one file-input event and blocks duplicate calls for one operation', async () => {
    const doc = documentFrom('<form><textarea aria-label="Message"></textarea><input id="first" type="file" multiple><input id="second" type="file" multiple></form>');
    const editor = doc.querySelector('textarea') as HTMLElement;
    const first = doc.querySelector('#first') as HTMLInputElement;
    const second = doc.querySelector('#second') as HTMLInputElement;
    let firstChanges = 0;
    let secondChanges = 0;
    first.addEventListener('change', () => { firstChanges += 1; });
    second.addEventListener('change', () => { secondChanges += 1; });
    const file = new File(['pdf'], 'lovable.pdf', { type: 'application/pdf' });
    const context = { operationId: 'duplicate-regression', attachmentIds: ['attachment-1'] };
    const [firstResult, duplicateResult] = await Promise.all([
      attachFilesWithCapabilities(editor, [file], doc, context),
      attachFilesWithCapabilities(editor, [file], doc, context),
    ]);
    expect(firstResult).toEqual(duplicateResult);
    expect(firstChanges + secondChanges).toBe(1);
    expect(Array.from(first.files || []).concat(Array.from(second.files || [])).map((item) => item.name)).toEqual(['lovable.pdf']);
  });

  it('does not dispatch input when a destination card is already pending upload', async () => {
    const doc = documentFrom('<form><textarea aria-label="Message"></textarea><input id="upload" type="file" multiple><div id="cards"></div></form>');
    const editor = doc.querySelector('textarea') as HTMLElement;
    const input = doc.querySelector('#upload') as HTMLInputElement;
    let changeCount = 0;
    input.addEventListener('change', () => {
      changeCount += 1;
      const card = doc.createElement('div');
      card.setAttribute('data-filename', 'lovable.pdf');
      card.textContent = 'Uploading... · PDF';
      doc.querySelector('#cards')?.appendChild(card);
    });
    let dropCount = 0;
    editor.addEventListener('drop', () => { dropCount += 1; });
    const result = await attachFilesWithCapabilities(editor, [new File(['pdf'], 'lovable.pdf', { type: 'application/pdf' })], doc, { operationId: 'pending-upload-regression', attachmentIds: ['attachment-2'] });
    expect(result.attempts[0]?.status).toBe('verified');
    expect(changeCount).toBe(1);
    expect(dropCount).toBe(0);
    expect(doc.querySelectorAll('[data-filename="lovable.pdf"]')).toHaveLength(1);
  });
});
