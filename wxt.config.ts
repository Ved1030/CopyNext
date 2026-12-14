import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'CopyNext',
    description: 'Copy anything. Paste anywhere. Local-first capture and transfer for web content.',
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
      default_title: 'CopyNext',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});
