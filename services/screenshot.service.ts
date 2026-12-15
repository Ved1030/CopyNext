import { browser } from 'wxt/browser';
import { getActiveTab } from './messaging.service';
import { saveCaptureToCollection } from './capture.service';
import { bounded } from './connection';
import { assertPrivacyConsent } from './privacy-consent';

export async function saveScreenshot(collectionId: string) {
  await assertPrivacyConsent();
  const tab = await getActiveTab();
  if (!tab?.id || tab.windowId === undefined || !/^https?:/.test(tab.url || '')) throw new Error('Open a webpage before taking a screenshot.');
  const dataUrl = await bounded(browser.tabs.captureVisibleTab(tab.windowId, { format: 'png' }), 10000);
  const current = await getActiveTab();
  if (current?.id !== tab.id || current.url !== tab.url) throw new Error('The active page changed during capture. Screenshot was not saved.');
  const dataBase64 = dataUrl.split(',')[1];
  if (!dataUrl.startsWith('data:image/png;base64,') || !dataBase64) throw new Error('The browser did not return a PNG screenshot.');
  return saveCaptureToCollection(collectionId, {
    type: 'screenshot', content: '', sourceUrl: tab.url, sourceTitle: tab.title,
    attachments: [{ filename: `screenshot-${Date.now()}.png`, mimeType: 'image/png', dataBase64, size: atob(dataBase64).length, status: 'captured' }],
  });
}
