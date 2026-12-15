export function detectPlatform(url: string | undefined): { platform: 'chatgpt'|'claude'|'gemini'|'deepseek'|'google'|'lovable'|'generic'; label: string } {
  if (!url) return { platform: 'generic', label: 'Unknown page' };
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    if (h === 'chatgpt.com' || h === 'chat.openai.com') return { platform: 'chatgpt', label: 'ChatGPT' };
    if (h === 'claude.ai') return { platform: 'claude', label: 'Claude' };
    if (h === 'gemini.google.com') return { platform: 'gemini', label: 'Gemini' };
    if (h === 'chat.deepseek.com') return { platform: 'deepseek', label: 'DeepSeek' };
    if (h === 'google.com' || (/^(www\.)?google\.[a-z.]+$/.test(h) && !h.startsWith('gemini.') && !h.startsWith('mail.') && !h.startsWith('docs.') && !h.startsWith('drive.'))) return { platform: 'google', label: 'Google Search' };
    if (h === 'lovable.dev' || h === 'www.lovable.dev') return { platform: 'lovable', label: 'Lovable' };
    return { platform: 'generic', label: h };
  } catch {
    return { platform: 'generic', label: 'Unknown page' };
  }
}

export function supportsConversationCapture(platform: string | undefined): boolean {
  return false;
}
