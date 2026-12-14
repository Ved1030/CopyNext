import { insertComposerText } from './insert-text';
import type { PlatformAdapter } from './platform-adapter';
import { isWritableEditor, resolveComposerForPlatform, resolveFileInputForComposer, setNativeInputValue, verifyEditorContains } from './composer-resolver';

export const genericAdapter: PlatformAdapter = {
  id: 'generic',
  label: 'Generic',
  matches: () => true,
  getCapabilities: () => ({ canCaptureConversation: false, canCaptureSelection: true, canInsertText: true, canAttachFiles: true }),
  detectEditor: () => resolveComposerForPlatform('generic'),
  async insertText(text, mode) {
    return insertComposerText(() => this.detectEditor(), text, mode);
  },
  async attachFiles(files: File[]) {
    const editor = this.detectEditor();
    const input = resolveFileInputForComposer(editor, 'generic');
    if (!input) return { ok: false, attached: [], failed: files.map((f) => ({ name: f.name, error: 'No file input scoped to a verified composer was found.' })), error: 'No file input scoped to a verified composer was found.' };
    const existing = Array.from(input.files || []);
    const dt = new DataTransfer();
    for (const f of existing) dt.items.add(f);
    for (const f of files) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, attached: files.map((f) => f.name), failed: [], preserved: existing.length };
  },
};
