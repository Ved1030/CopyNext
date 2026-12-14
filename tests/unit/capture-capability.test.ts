import { describe, expect, it } from 'vitest';
import { supportsConversationCapture, detectPlatform } from '@/adapters/platform-shared';
import { chatgptAdapter, claudeAdapter, geminiAdapter } from '@/adapters/site-adapters';

describe('conversation capture capability', () => {
  it('detects supported conversation platforms', () => {
    expect(detectPlatform('https://chatgpt.com/c/abc').platform).toBe('chatgpt');
    expect(detectPlatform('https://chat.openai.com/c/abc').platform).toBe('chatgpt');
    expect(detectPlatform('https://claude.ai/chat/abc').platform).toBe('claude');
    expect(supportsConversationCapture('chatgpt')).toBe(false);
    expect(supportsConversationCapture('claude')).toBe(false);
    expect(supportsConversationCapture('gemini')).toBe(false);
  });

  it('adapters expose conversation capability as expected', () => {
    expect(chatgptAdapter.getCapabilities().canCaptureConversation).toBe(false);
    expect(claudeAdapter.getCapabilities().canCaptureConversation).toBe(false);
    expect(geminiAdapter.getCapabilities().canCaptureConversation).toBe(false);
  });
});
