import { insertComposerText } from './insert-text';
import { genericAdapter } from './generic.adapter';
import type { PlatformAdapter } from './platform-adapter';
import { isWritableEditor, resolveComposerForPlatform, resolveFileInputForComposer, setNativeInputValue, verifyEditorContains } from './composer-resolver';

function makeSiteAdapter(cfg: { id: PlatformAdapter['id']; label: string; hosts: string[]; extractConversation?: PlatformAdapter['extractConversation'] }): PlatformAdapter {
  return {
    ...genericAdapter,
    id: cfg.id,
    label: cfg.label,
    matches(url: string) {
      try { const h = new URL(url).hostname; return cfg.hosts.includes(h); } catch { return false; }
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
    async attachFiles(files: File[]) {
      const editor = this.detectEditor();
      const input = resolveFileInputForComposer(editor, cfg.id);
      if (!input) return { ok: false, attached: [], failed: files.map((f) => ({ name: f.name, error: `No file input found on ${cfg.label}.` })), error: `No file input found on ${cfg.label}.` };
      const dt = new DataTransfer();
      const existing = Array.from(input.files || []);
      for (const f of existing) dt.items.add(f);
      for (const f of files) dt.items.add(f);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return { ok: true, attached: files.map((f) => f.name), failed: [], preserved: existing.length };
    },
    extractConversation: cfg.extractConversation,
  };
}

export const chatgptAdapter = makeSiteAdapter({
  id: 'chatgpt',
  label: 'ChatGPT',
  hosts: ['chatgpt.com', 'chat.openai.com'],
});

export const claudeAdapter = makeSiteAdapter({
  id: 'claude',
  label: 'Claude',
  hosts: ['claude.ai'],
});

export const geminiAdapter = makeSiteAdapter({
  id: 'gemini',
  label: 'Gemini',
  hosts: ['gemini.google.com'],
});

export const deepseekAdapter = makeSiteAdapter({
  id: 'deepseek',
  label: 'DeepSeek',
  hosts: ['chat.deepseek.com'],
});

export const googleSearchAdapter = makeSiteAdapter({
  id: 'google',
  label: 'Google Search',
  hosts: ['www.google.com', 'google.com'],
});
