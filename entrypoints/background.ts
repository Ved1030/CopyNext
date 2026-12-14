import { saveCaptureToCollection } from '@/services/capture.service';
import { db } from '@/database';
import { bounded, ensureContentConnection } from '@/services/connection';
import { browser } from 'wxt/browser';
import { detectPlatform } from '@/adapters/platform-shared';
import type { CapturePayload, RuntimeMessage } from '@/types';

const MENU_SELECTION = 'copynext-capture-selection';
const MENU_IMAGE = 'copynext-capture-image';
const MENU_FILE = 'copynext-capture-file';

async function getActiveTab() {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id) return tab;
  const [fallback] = await browser.tabs.query({ active: true, currentWindow: true });
  return fallback;
}

async function deliverCapture(capture: CapturePayload) {
  const state = await browser.storage.local.get('copynext_selected_collection');
  const id = state.copynext_selected_collection;
  if (typeof id === 'string' && await db.collections.get(id)) {
    await saveCaptureToCollection(id, capture);
    await browser.storage.local.set({ copynext_capture_saved: { collectionId: id, at: Date.now() } });
  } else {
    await browser.storage.local.set({ copynext_pending_capture: capture });
  }
}

async function ensureContextMenus() {
  try { await browser.contextMenus.removeAll(); } catch { /* ignore */ }
  browser.contextMenus.create({ id: MENU_SELECTION, title: 'Save selection to CopyNext', contexts: ['selection'] });
  browser.contextMenus.create({ id: MENU_FILE, title: 'Save file to CopyNext', contexts: ['link'] });
  browser.contextMenus.create({ id: MENU_IMAGE, title: 'Save image to CopyNext', contexts: ['image'] });
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => { void ensureContextMenus(); });
  browser.runtime.onStartup?.addListener?.(() => { void ensureContextMenus(); });

  // Open side panel on action click when supported.
  browser.action?.onClicked?.addListener?.(async (tab) => {
    try {
      if (browser.sidePanel?.open && tab.windowId !== undefined) {
        await browser.sidePanel.open({ windowId: tab.windowId });
      }
    } catch {
      // ignore; popup may be used
    }
  });

  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab?.id) return;
    if (browser.sidePanel?.open && tab.windowId !== undefined) void browser.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    try {
      await ensureContentConnection(tab.id);
      if (info.menuItemId === MENU_SELECTION) {
        let res = await bounded(browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_SELECTION' }, { frameId: 0 }), 20000) as any;
        if ((!res?.ok || (info.frameId && info.frameId !== 0)) && info.selectionText) {
          res = { ok: true, capture: { type: 'text', content: info.selectionText, sourceUrl: info.frameUrl || tab.url, sourceTitle: tab.title } };
        }
        if (res?.ok && res.capture) {
          await deliverCapture({ ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title });
        } else {
          await browser.storage.local.set({ copynext_last_error: res?.error || 'No selection captured.' });
        }
      } else if (info.menuItemId === MENU_IMAGE && info.srcUrl) {
        const res = await bounded(browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_IMAGE', payload: { url: info.srcUrl } }, { frameId: 0 }), 20000) as any;
        if (!res?.ok || !res.capture) throw new Error(res?.error || 'Original image bytes were not accessible. Use manual upload or download the image and add it to CopyNext.');
        await deliverCapture({ ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title });
      } else if (info.menuItemId === MENU_FILE && info.linkUrl) {
        const filename = info.linkUrl.split('/').pop()?.split('?')[0];
        const res = await bounded(browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_FILE', payload: { url: info.linkUrl, filename } }, { frameId: 0 }), 20000) as any;
        if (!res?.ok || !res.capture) throw new Error(res?.error || 'Original file bytes were not accessible. Use manual upload instead.');
        await deliverCapture({ ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title });
      }
    } catch (e) {
      await browser.storage.local.set({ copynext_last_error: e instanceof Error ? e.message : 'Capture failed' });
    }
  });

  browser.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
    if (!message || !['ENSURE_CONNECTION', 'PING', 'GET_ACTIVE_TAB', 'OPEN_SIDE_PANEL'].includes(message.type)) return;
    (async () => {
      switch (message.type) {
        case 'ENSURE_CONNECTION':
          if (!_sender.url?.startsWith(browser.runtime.getURL('/'))) throw new Error('Connection recovery is available only from CopyNext extension pages.');
          await ensureContentConnection(message.payload.tabId);
          sendResponse({ ok: true });
          return;
        case 'PING':
          sendResponse({ ok: true });
          return;
        case 'GET_ACTIVE_TAB': {
          const tab = await getActiveTab();
          if (!tab?.id) { sendResponse({ ok: false, error: 'No active tab found.' }); return; }
          sendResponse({ ok: true, tab: { id: tab.id, url: tab.url, title: tab.title } });
          return;
        }
        case 'OPEN_SIDE_PANEL': {
          const tab = await getActiveTab();
          if (browser.sidePanel?.open && tab?.windowId !== undefined) {
            await browser.sidePanel.open({ windowId: tab.windowId });
            sendResponse({ ok: true });
          } else {
            sendResponse({ ok: false, error: 'Side panel not available in this browser context.' });
          }
          return;
        }
        default:
          // Let content scripts or other listeners handle unknown messages.
          return;
      }
    })().catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'CopyNext request failed.' }));
    return true;
  });
});
