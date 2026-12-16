import { getActiveTab, sendMessageToTab } from './messaging.service';
import type { InsertMode, TransferFormatOptions, TransferResult } from '@/types';
import { blobToDataBase64 } from '@/utils';
import { db, encryptedGetItemsByIds, listAttachmentsForItem, resolveEncryptedStorageMode } from '@/database';
import { detectPlatform, supportsConversationCapture } from '@/adapters/platform-shared';
import { formatTransferText } from './transfer-format';
import { shouldBlockTransfer } from './transfer-guard';
import { getPrivacyConsent, hasCurrentPrivacyConsent, privacyConsentRequired } from './privacy-consent';

export const TRANSFER_TIMEOUT_MS = 30_000;
const activeTransfers = new Map<number, string>();

export type ActivePlatformInfo = {
  ok: boolean;
  platform: 'chatgpt' | 'claude' | 'gemini' | 'deepseek' | 'google' | 'lovable' | 'generic';
  label: string;
  canInsertText: boolean;
  canAttachFiles: boolean;
  canCaptureConversation: boolean;
  supportsConversationCapture: boolean;
  contentScriptConnected: boolean;
  url?: string;
  tabId?: number;
  title?: string;
  error?: string;
};

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message = 'Transfer timed out. Verify the destination and try again manually.'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error(message)); } }, timeoutMs);
    promise.then((value) => { if (!settled) { settled = true; clearTimeout(timer); resolve(value); } }, (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
  });
}

export async function getActivePlatformInfo(): Promise<ActivePlatformInfo> {
  if (!hasCurrentPrivacyConsent(await getPrivacyConsent())) return { ok: false, platform: 'generic', label: 'Privacy consent required', canInsertText: false, canAttachFiles: false, canCaptureConversation: false, supportsConversationCapture: false, contentScriptConnected: false, error: privacyConsentRequired().message };
  const tab = await getActiveTab();
  const detected = detectPlatform(tab?.url);
  const supportedConversation = supportsConversationCapture(detected.platform);
  if (!tab?.id) return { ok: false, platform: 'generic', label: 'No active tab', canInsertText: false, canAttachFiles: false, canCaptureConversation: false, supportsConversationCapture: false, contentScriptConnected: false, error: 'No active tab found.' };
  try {
    const res = await sendMessageToTab(tab.id, { type: 'GET_PLATFORM_INFO' });
    if (res?.ok) return { ...res, canCaptureConversation: !!res.canCaptureConversation || supportedConversation, supportsConversationCapture: supportedConversation, contentScriptConnected: true, tabId: tab.id, url: res.url ?? tab.url, title: res.title ?? tab.title };
    return { ok: false, platform: detected.platform, label: detected.label, canInsertText: false, canAttachFiles: false, canCaptureConversation: supportedConversation, supportsConversationCapture: supportedConversation, contentScriptConnected: false, url: tab.url, tabId: tab.id, title: tab.title, error: res?.error || 'Content script did not respond on this page.' };
  } catch (error) {
    return { ok: false, platform: detected.platform, label: detected.label, canInsertText: false, canAttachFiles: false, canCaptureConversation: supportedConversation, supportsConversationCapture: supportedConversation, contentScriptConnected: false, url: tab.url, tabId: tab.id, title: tab.title, error: `${detected.label} detected, but page access failed: ${error instanceof Error ? error.message : 'Check extension site access.'}` };
  }
}

export async function transferCollectionToActiveTab(args: {
  itemIds: string[];
  mode: InsertMode;
  format: 'original' | 'formatted' | 'markdown';
  formatOptions?: Partial<TransferFormatOptions>;
  expectedTabId?: number;
  expectedUrl?: string;
}): Promise<TransferResult> {
  if (!hasCurrentPrivacyConsent(await getPrivacyConsent())) return { ok: false, platform: 'generic', textInserted: false, attachments: [], warnings: [], error: privacyConsentRequired().message };
  const tab = await getActiveTab();
  if (!tab?.id) return { ok: false, platform: 'generic', textInserted: false, attachments: [], warnings: [], error: 'No active tab found.' };
  const platform = detectPlatform(tab.url).platform;
  const blockReason = shouldBlockTransfer({ expectedTabId: args.expectedTabId, actualTabId: tab.id, expectedUrl: args.expectedUrl, actualUrl: tab.url });
  if (blockReason) return { ok: false, platform, textInserted: false, attachments: [], warnings: [], error: blockReason };
  const previous = activeTransfers.get(tab.id);
  if (previous) return { ok: false, platform, textInserted: false, attachments: [], warnings: [], error: 'A transfer is already in progress for this destination.' };
  const operationId = `transfer_${crypto.randomUUID()}`;
  activeTransfers.set(tab.id, operationId);
  try {
    const encryptedMode = await resolveEncryptedStorageMode();
    const items = encryptedMode ? await encryptedGetItemsByIds(args.itemIds) : (await db.items.bulkGet(args.itemIds)).filter(Boolean);
    const ordered = args.itemIds.map((id) => items.find((i) => i!.id === id)).filter(Boolean) as NonNullable<typeof items[number]>[];
    const attachments = encryptedMode ? (await Promise.all(args.itemIds.map((id) => listAttachmentsForItem(id)))).flat() : await db.attachments.where('itemId').anyOf(args.itemIds).toArray();
    const byItem = new Map<string, Array<{ filename: string; mimeType: string; size: number }>>();
    const payloadByItem = new Map<string, Array<{ attachmentId: string; filename: string; mimeType: string; dataBase64: string; size: number }>>();
    // Metadata is retained for formatting; Blob-bearing records are released
    // from the working array as soon as each selected file is encoded.
    for (let index = 0; index < attachments.length; index++) {
      const attachment = attachments[index];
      if (!attachment) continue;
      const size = attachment.blob.size;
      if (size > 25 * 1024 * 1024) throw new Error(`${attachment.filename} exceeds the 25 MB transfer limit. Download and upload it manually.`);
      const metadata = { filename: attachment.filename, mimeType: attachment.mimeType, size };
      const itemMetadata = byItem.get(attachment.itemId) ?? [];
      itemMetadata.push(metadata);
      byItem.set(attachment.itemId, itemMetadata);
      const itemPayload = payloadByItem.get(attachment.itemId) ?? [];
      itemPayload.push({ attachmentId: String(attachment.id), ...metadata, dataBase64: await blobToDataBase64(attachment.blob) });
      payloadByItem.set(attachment.itemId, itemPayload);
      attachments[index] = undefined as never;
    }
    const text = formatTransferText(ordered as any[], byItem, args.format, args.formatOptions);
    const attachmentPayloads = ordered.flatMap((item) => payloadByItem.get(item.id) ?? []);
    if (!text.trim() && attachmentPayloads.length === 0) return { ok: false, operationId, platform, textInserted: false, attachments: [], warnings: [], error: 'Nothing to transfer. Select items with text or supported attachments.' };
    const response = await withTimeout(sendMessageToTab(tab.id, { type: 'TRANSFER_TO_PAGE', payload: { operationId, expectedUrl: tab.url, expiresAt: Date.now() + TRANSFER_TIMEOUT_MS, text, attachments: attachmentPayloads, mode: args.mode } }), TRANSFER_TIMEOUT_MS);
    if (!response || response.operationId !== operationId) return { ok: false, operationId, platform, textInserted: false, attachments: [], warnings: [], error: 'Stale transfer response ignored. Verify the destination before trying again.' };
    const current = await getActiveTab();
    if (!current?.id || current.id !== tab.id) return { ...response, operationId, ok: false, error: 'Destination tab changed or closed during transfer. Verify the target page before sending.' };
    if (args.expectedUrl && current.url) {
      try { if (new URL(args.expectedUrl).origin !== new URL(current.url).origin) return { ...response, operationId, ok: false, error: 'Destination navigated during transfer. Verify the target page before sending.' }; } catch { /* initial URL guard already ran */ }
    }
    return { ...response, operationId };
  } catch (e) {
    return { ok: false, operationId, platform, textInserted: false, attachments: [], warnings: [], error: e instanceof Error ? e.message : 'Transfer failed. Reload the destination page and try again.' };
  } finally {
    if (activeTransfers.get(tab.id) === operationId) activeTransfers.delete(tab.id);
  }
}
