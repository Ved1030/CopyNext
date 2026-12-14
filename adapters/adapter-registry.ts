import type { PlatformAdapter } from './platform-adapter';
import { genericAdapter } from './generic.adapter';
import { chatgptAdapter, claudeAdapter, deepseekAdapter, geminiAdapter } from './site-adapters';

const adapters: PlatformAdapter[] = [chatgptAdapter, claudeAdapter, geminiAdapter, deepseekAdapter, genericAdapter];

export function getAdapterForUrl(url: string | undefined): PlatformAdapter {
  if (!url) return genericAdapter;
  return adapters.find((a) => a.matches(url)) ?? genericAdapter;
}

export function getAllAdapters() { return adapters; }
