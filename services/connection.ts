import { browser } from 'wxt/browser';

export const CONNECTION_PROTOCOL = 2;
const connecting = new Map<number, Promise<void>>();
export function bounded<T>(task: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('ClipRelay operation timed out. No action was retried.'));
    }, ms);
    task.then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }, (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
  });
}

// Background only. Serialize recovery so simultaneous panel requests inject once.
export function ensureContentConnection(tabId: number): Promise<void> {
  if (!Number.isInteger(tabId) || tabId <= 0) return Promise.reject(new Error('No valid destination tab was selected.'));
  const pending = connecting.get(tabId);
  if (pending) return pending;
  const task = (async () => {
    const ping = () => bounded(browser.tabs.sendMessage(tabId, { type: 'PING' }, { frameId: 0 }), 5000);
    try {
      const reply = await ping();
      if (reply?.ok && reply.protocol === CONNECTION_PROTOCOL) return;
    } catch (error) {
      // A timeout may indicate a frozen content script; allow one recovery attempt.
      if (!/receiving end does not exist|could not establish connection|message port closed|timed?\s?out/i.test(String(error))) throw error;
    }
    const tab = await browser.tabs.get(tabId).catch(() => undefined);
    if (!tab?.id) throw new Error('The destination tab was closed or is unavailable.');
    if (!tab.url || !/^(https?:|file:)/.test(tab.url)) throw new Error('This browser page does not allow ClipRelay access.');
    const files = browser.runtime.getManifest().content_scripts?.flatMap((entry) => entry.js ?? []) ?? [];
    if (!files.length) throw new Error('ClipRelay content script is missing from the installed build.');
    // Inject into all frames to handle iframes (e.g., ChatGPT composer in iframe)
    await bounded(browser.scripting.executeScript({ target: { tabId, allFrames: true }, files: files as ['/content-scripts/content.js'] }), 5000);
    const reply = await ping();
    if (!reply?.ok || reply.protocol !== CONNECTION_PROTOCOL) throw new Error('ClipRelay could not establish a page connection. Check extension site access.');
  })();
  connecting.set(tabId, task);
  void task.finally(() => connecting.delete(tabId)).catch(() => {});
  return task;
}
