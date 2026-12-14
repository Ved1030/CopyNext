import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'ClipRelay',
    description: 'Copy anything. Paste anywhere. Private local-first multimedia clipboard for text, images, PDFs, and files.',
    permissions: ['storage', 'contextMenus', 'activeTab', 'scripting', 'sidePanel', 'tabs'],
    host_permissions: [
      '<all_urls>',
      'https://chatgpt.com/*',
      'https://chat.openai.com/*',
      'https://claude.ai/*',
      'https://gemini.google.com/*',
      'https://chat.deepseek.com/*',
    ],
    action: {
      default_title: 'ClipRelay',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});