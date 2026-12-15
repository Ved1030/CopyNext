import { insertComposerText } from './insert-text';
import { genericAdapter } from './generic.adapter';
import type { PlatformAdapter } from './platform-adapter';
import { resolveComposerForPlatform } from './composer-resolver';
import { attachFilesWithCapabilities } from './attachment-engine';
import type { AttachmentTransferContext } from './attachment-engine';

function makeSiteAdapter(cfg: { id: PlatformAdapter['id']; label: string; hosts: string[] | ((hostname: string) => boolean); extractConversation?: PlatformAdapter['extractConversation'] }): PlatformAdapter {
  return {
    ...genericAdapter,
    id: cfg.id,
    label: cfg.label,
    matches(url: string) {
      try {
        const h = new URL(url).hostname.toLowerCase();
        return typeof cfg.hosts === 'function' ? cfg.hosts(h) : cfg.hosts.includes(h);
      } catch { return false; }
    },
    getCapabilities() {
      return { canCaptureConversation: false, canCaptureSelection: true, canInsertText: true, canAttachFiles: true };
    },
    detectEditor() {
      return resolveComposerForPlatform(cfg.id) ?? null;
    },
    async insertText(text, mode) {
      return insertComposerText(() => this.detectEditor(), text, mode);
    },
    async attachFiles(files: File[], context?: AttachmentTransferContext) { return attachFilesWithCapabilities(this.detectEditor(), files, document, context); },
    extractConversation: cfg.extractConversation,
  };
}

export const chatgptAdapter = makeSiteAdapter({ id: 'chatgpt', label: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'] });
export const claudeAdapter = makeSiteAdapter({ id: 'claude', label: 'Claude', hosts: ['claude.ai'] });
export const geminiAdapter = makeSiteAdapter({ id: 'gemini', label: 'Gemini', hosts: ['gemini.google.com'] });
export const deepseekAdapter = makeSiteAdapter({ id: 'deepseek', label: 'DeepSeek', hosts: ['chat.deepseek.com'] });
export const lovableAdapter = makeSiteAdapter({ id: 'lovable', label: 'Lovable', hosts: ['lovable.dev', 'www.lovable.dev'] });
export const googleSearchAdapter = makeSiteAdapter({
  id: 'google',
  label: 'Google Search',
  hosts: (h) => h === 'google.com' || (/^(www\.)?google\.[a-z.]+$/.test(h) && !h.startsWith('gemini.') && !h.startsWith('mail.') && !h.startsWith('docs.') && !h.startsWith('drive.')),
});
