import { saveCaptureToCollection } from '@/services/capture.service';
import { db } from '@/database';
import { bounded, ensureContentConnection } from '@/services/connection';
import { browser } from 'wxt/browser';
import { detectPlatform } from '@/adapters/platform-shared';
import type { CapturePayload, RuntimeMessage } from '@/types';
import { isExtensionPageSender, isExtensionSender } from '@/services/runtime-validation';
import { getPrivacyConsent, hasCurrentPrivacyConsent, PRIVACY_CONSENT_REQUIRED_MESSAGE, PRIVACY_CONSENT_VERSION, setPrivacyConsent } from '@/services/privacy-consent';
import { clearPendingCapture, getCollection, getPendingCapture, setPendingCapture } from '@/database';

const MENU_SELECTION = 'cliprelay-capture-selection';
const MENU_IMAGE = 'cliprelay-capture-image';
const MENU_FILE = 'cliprelay-capture-file';

async function getActiveTab() {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id) return tab;
  const [fallback] = await browser.tabs.query({ active: true, currentWindow: true });
  return fallback;
}

async function deliverCapture(capture: CapturePayload) {
  if (!hasCurrentPrivacyConsent(await getPrivacyConsent())) throw new Error(PRIVACY_CONSENT_REQUIRED_MESSAGE);
  const state = await browser.storage.local.get('cliprelay_selected_collection');
  const id = state.cliprelay_selected_collection;
  if (typeof id === 'string' && await getCollection(id)) {
    await saveCaptureToCollection(id, capture);
    await browser.storage.local.set({ cliprelay_capture_saved: { collectionId: id, at: Date.now() } });
  } else {
    await setPendingCapture(capture);
  }
}

async function ensureContextMenus() {
  try { await browser.contextMenus.removeAll(); } catch { /* ignore */ }
  browser.contextMenus.create({ id: MENU_SELECTION, title: 'Save selection to ClipRelay', contexts: ['selection'] });
  browser.contextMenus.create({ id: MENU_FILE, title: 'Save file to ClipRelay', contexts: ['link'] });
  browser.contextMenus.create({ id: MENU_IMAGE, title: 'Save image to ClipRelay', contexts: ['image'] });
}

async function restrictLocalStorage() {
  const storage = browser.storage.local as typeof browser.storage.local & { setAccessLevel?: (options: { accessLevel: 'TRUSTED_CONTEXTS' | 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }) => Promise<void> };
  if (storage.setAccessLevel) await storage.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
}

export default defineBackground(() => {
  void restrictLocalStorage().catch(() => { /* older browsers may not expose storage access levels */ });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const retention = changes.cliprelay_attachment_retention_enabled;
    const consent = changes.cliprelay_privacy_consent;
    const consentState = consent?.newValue as { decision?: string; version?: number } | undefined;
    if (!retention && !consent) return;
    void browser.tabs.query({}).then((tabs) => {
      for (const tab of tabs) {
        if (tab.id === undefined || !/^https?:|^file:/i.test(tab.url || '')) continue;
        if (retention) void browser.tabs.sendMessage(tab.id, { type: 'ATTACHMENT_RETENTION_UPDATED', enabled: retention.newValue === true }).catch(() => {});
        if (consent) void browser.tabs.sendMessage(tab.id, { type: 'PRIVACY_CONSENT_UPDATED', accepted: consentState?.decision === 'accepted' && consentState?.version === PRIVACY_CONSENT_VERSION }).catch(() => {});
      }
    }).catch(() => {});
  });
  browser.runtime.onInstalled.addListener(() => { void ensureContextMenus(); });
  browser.runtime.onStartup?.addListener?.(() => { void ensureContextMenus(); });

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
      if (!hasCurrentPrivacyConsent(await getPrivacyConsent())) {
        await browser.storage.local.set({ cliprelay_last_error: PRIVACY_CONSENT_REQUIRED_MESSAGE });
        return;
      }
      await ensureContentConnection(tab.id);
      if (info.menuItemId === MENU_SELECTION) {
        let res = await bounded(browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_SELECTION' }, { frameId: 0 }), 20000) as any;
        if ((!res?.ok || (info.frameId && info.frameId !== 0)) && info.selectionText) {
          res = { ok: true, capture: { type: 'text', content: info.selectionText, sourceUrl: info.frameUrl || tab.url, sourceTitle: tab.title } };
        }
        if (res?.ok && res.capture) {
          await deliverCapture({ ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title });
        } else {
          await browser.storage.local.set({ cliprelay_last_error: res?.error || 'No selection captured.' });
        }
      } else if (info.menuItemId === MENU_IMAGE && info.srcUrl) {
        const res = await bounded(browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_IMAGE', payload: { url: info.srcUrl } }, { frameId: 0 }), 20000) as any;
        if (!res?.ok || !res.capture) throw new Error(res?.error || 'Original image bytes were not accessible. Use manual upload or download the image and add it to ClipRelay.');
        await deliverCapture({ ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title });
      } else if (info.menuItemId === MENU_FILE && info.linkUrl) {
        const filename = info.linkUrl.split('/').pop()?.split('?')[0];
        const res = await bounded(browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_FILE', payload: { url: info.linkUrl, filename } }, { frameId: 0 }), 20000) as any;
        if (!res?.ok || !res.capture) throw new Error(res?.error || 'Original file bytes were not accessible. Use manual upload instead.');
        await deliverCapture({ ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title });
      }
    } catch (e) {
      await browser.storage.local.set({ cliprelay_last_error: e instanceof Error ? e.message : 'Capture failed' });
    }
  });

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    const isConsentRead = !!message && typeof message === 'object' && (message as { type?: unknown }).type === 'GET_PRIVACY_CONSENT';
    if (!isExtensionPageSender(_sender, browser.runtime.id, browser.runtime.getURL('/')) && !(isConsentRead && isExtensionSender(_sender, browser.runtime.id))) { sendResponse({ ok: false, error: 'ClipRelay accepts privileged requests only from its own extension pages.' }); return true; }
    const request = message as any;
    if (import.meta.env.MODE === 'test' && request?.type === 'ENCRYPTED_STORAGE_TEST') {
      void import('@/services/encrypted-test-harness').then(({ encryptedStorageTestHarness }) => encryptedStorageTestHarness(String(request.payload?.command || ''))).then((result) => sendResponse({ ok: true, result })).catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Encrypted storage test failed.' }));
      return true;
    }
    if (!request || !['ENSURE_CONNECTION', 'PING', 'GET_ACTIVE_TAB', 'OPEN_SIDE_PANEL', 'GET_PRIVACY_CONSENT', 'SET_PRIVACY_CONSENT'].includes(request.type || '')) { sendResponse({ ok: false, error: 'Unknown ClipRelay request.' }); return true; }
    if (request.type === 'ENSURE_CONNECTION' && (!request.payload || typeof request.payload.tabId !== 'number' || !Number.isInteger(request.payload.tabId) || request.payload.tabId <= 0)) { sendResponse({ ok: false, error: 'Invalid destination tab.' }); return true; }
    (async () => {
      switch (request.type) {
        case 'ENSURE_CONNECTION':
          if (!hasCurrentPrivacyConsent(await getPrivacyConsent())) { sendResponse({ ok: false, error: PRIVACY_CONSENT_REQUIRED_MESSAGE }); return; }
          await ensureContentConnection(request.payload!.tabId as number);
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
        case 'GET_PRIVACY_CONSENT': {
          const retention = await browser.storage.local.get('cliprelay_attachment_retention_enabled');
          sendResponse({ ok: true, state: await getPrivacyConsent(), currentVersion: PRIVACY_CONSENT_VERSION, attachmentRetentionEnabled: retention.cliprelay_attachment_retention_enabled === true });
          return;
        }
        case 'SET_PRIVACY_CONSENT': {
          const decision = (request as any).payload?.decision;
          if (decision !== 'accepted' && decision !== 'declined') { sendResponse({ ok: false, error: 'Invalid privacy consent decision.' }); return; }
          const state = await setPrivacyConsent(decision);
          const active = await getActiveTab();
          if (active?.id) {
            void browser.tabs.sendMessage(active.id, { type: 'PRIVACY_CONSENT_UPDATED', accepted: decision === 'accepted' }, { frameId: 0 }).catch(() => {});
          }
          sendResponse({ ok: true, state });
          return;
        }
        default:
          return;
      }
    })().catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'ClipRelay request failed.' }));
    return true;
  });
});
