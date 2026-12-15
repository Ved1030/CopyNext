import { insertComposerText } from './insert-text';
import type { PlatformAdapter } from './platform-adapter';
import { resolveComposerForPlatform } from './composer-resolver';
import { attachFilesWithCapabilities } from './attachment-engine';
import type { AttachmentTransferContext } from './attachment-engine';

export const genericAdapter: PlatformAdapter = {
  id: 'generic',
  label: 'Generic',
  matches: () => true,
  getCapabilities: () => ({ canCaptureConversation: false, canCaptureSelection: true, canInsertText: true, canAttachFiles: true }),
  detectEditor: () => resolveComposerForPlatform('generic'),
  async insertText(text, mode) {
    return insertComposerText(() => this.detectEditor(), text, mode);
  },
  async attachFiles(files: File[], context?: AttachmentTransferContext) {
    const editor = this.detectEditor();
    return attachFilesWithCapabilities(editor, files, document, context);
  },
};
