import { browser } from 'wxt/browser';
import type { Browser } from 'wxt/browser';
import type { MessageOf, ResponseOf, RuntimeMessageType } from '@/types';
import { bounded } from './connection';
import { assertPrivacyConsent } from './privacy-consent';

export async function sendMessage<T extends RuntimeMessageType>(message: MessageOf<T>): Promise<ResponseOf<T>> {
  return await browser.runtime.sendMessage(message) as ResponseOf<T>;
}

export async function sendMessageToTab<T extends RuntimeMessageType>(tabId: number, message: MessageOf<T>): Promise<ResponseOf<T>> {
  await assertPrivacyConsent();
  const connection = await bounded(browser.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId } }), 10000);
  if (!connection?.ok) throw new Error(connection?.error || 'ClipRelay cannot connect to this page. Check extension site access.');
  return await bounded(browser.tabs.sendMessage(tabId, message, { frameId: 0 }), 30000) as ResponseOf<T>;
}

export async function getActiveTab(): Promise<Browser.tabs.Tab | undefined> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id) return tab;
  const [fallback] = await browser.tabs.query({ active: true, currentWindow: true });
  return fallback;
}
