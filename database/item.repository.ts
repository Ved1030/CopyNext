import { db } from './db';
import type { Attachment, AttachmentMetadata, CapturePayload, CollectionItem, ItemWithAttachments } from '@/types';
import { now, uid, dataBase64ToBlob, sha256Hex } from '@/utils';
import { resolveEncryptedStorageMode } from './encryption-mode';
import { encryptedAddItem, encryptedAddItemWithBlobs, encryptedAddItemsBulk, encryptedDeleteAllItemsInCollection, encryptedDeleteItem, encryptedListItems, encryptedMoveItem, encryptedUpdateItemContent } from './encrypted.repository';

export async function listItems(collectionId: string): Promise<ItemWithAttachments[]> {
  if (await resolveEncryptedStorageMode()) return encryptedListItems(collectionId);
  const items = await db.items.where('collectionId').equals(collectionId).sortBy('position');
  const ids = items.map((i) => i.id);
  const byItem = new Map<string, AttachmentMetadata[]>();
  if (ids.length) {
    // The side panel only needs attachment metadata. Stream records one at a
    // time so large Blobs do not remain in React state after this query.
    await db.attachments.where('itemId').anyOf(ids).each((attachment) => {
      const { blob: _blob, ...metadata } = attachment;
      const arr = byItem.get(attachment.itemId) ?? [];
      arr.push(metadata);
      byItem.set(attachment.itemId, arr);
    });
  }
  return items.map((item) => ({ ...item, attachments: byItem.get(item.id) ?? [] }));
}

async function addAttachments(itemId: string, createdAt: number, payload: CapturePayload) {
  const seen = new Set<string>();
  for (const att of payload.attachments ?? []) {
    const blob = dataBase64ToBlob(att.dataBase64, att.mimeType);
    const checksum = att.checksum || await sha256Hex(blob);
    // New items have no existing attachment records. Keep duplicate
    // prevention in memory instead of re-reading the table for every file.
    const key = `${checksum}:${blob.size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const attachment: Attachment = {
      id: uid('att'),
      itemId,
      filename: att.filename,
      mimeType: att.mimeType,
      size: att.size || blob.size,
      blob,
      createdAt,
      checksum,
    };
    await db.attachments.add(attachment);
  }
}

export async function addItem(collectionId: string, payload: CapturePayload): Promise<CollectionItem> {
  if (await resolveEncryptedStorageMode()) return encryptedAddItem(collectionId, payload);
  const t = now();
  const existing = await db.items.where('collectionId').equals(collectionId).count();
  const item: CollectionItem = {
    id: uid('item'),
    collectionId,
    type: payload.type,
    content: payload.content ?? '',
    role: payload.role,
    sourcePlatform: payload.sourcePlatform,
    sourceUrl: payload.sourceUrl,
    sourceTitle: payload.sourceTitle,
    sourceMessageId: payload.sourceMessageId,
    position: existing,
    createdAt: t,
    updatedAt: t,
  };
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    await db.items.add(item);
    await addAttachments(item.id, t, payload);
    await db.collections.update(collectionId, { updatedAt: now() });
  });
  return item;
}

export async function addItemsBulk(collectionId: string, payloads: CapturePayload[]): Promise<number> {
  if (await resolveEncryptedStorageMode()) return encryptedAddItemsBulk(collectionId, payloads);
  if (!payloads.length) return 0;
  const t = now();
  const basePos = await db.items.where('collectionId').equals(collectionId).count();
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    for (let i = 0; i < payloads.length; i++) {
      const payload = payloads[i]!;
      const item: CollectionItem = {
        id: uid('item'),
        collectionId,
        type: payload.type,
        content: payload.content ?? '',
        role: payload.role,
        sourcePlatform: payload.sourcePlatform,
        sourceUrl: payload.sourceUrl,
        sourceTitle: payload.sourceTitle,
        sourceMessageId: payload.sourceMessageId,
        position: basePos + i,
        createdAt: t,
        updatedAt: t,
      };
      await db.items.add(item);
      await addAttachments(item.id, t, payload);
    }
    await db.collections.update(collectionId, { updatedAt: now() });
  });
  return payloads.length;
}

export async function addItemWithBlobs(
  collectionId: string,
  payload: Omit<CapturePayload, 'attachments'>,
  attachments: Array<{ filename: string; mimeType: string; blob: Blob; checksum?: string }>,
): Promise<CollectionItem> {
  if (await resolveEncryptedStorageMode()) return encryptedAddItemWithBlobs(collectionId, payload, attachments);
  // WebCrypto/Blob reads can let an IndexedDB transaction auto-close. Finish
  // them before opening the transaction, then persist all records atomically.
  const prepared = await Promise.all(attachments.map(async (attachment) => ({
    ...attachment, checksum: attachment.checksum || await sha256Hex(attachment.blob),
  })));
  const t = now();
  const existing = await db.items.where('collectionId').equals(collectionId).count();
  const item: CollectionItem = {
    id: uid('item'),
    collectionId,
    type: payload.type,
    content: payload.content ?? '',
    role: payload.role,
    sourcePlatform: payload.sourcePlatform,
    sourceUrl: payload.sourceUrl,
    sourceTitle: payload.sourceTitle,
    sourceMessageId: payload.sourceMessageId,
    position: existing,
    createdAt: t,
    updatedAt: t,
  };
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    await db.items.add(item);
    const seen = new Set<string>();
    for (const a of prepared) {
      const checksum = a.checksum;
      const key = `${checksum}:${a.blob.size}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await db.attachments.add({ id: uid('att'), itemId: item.id, filename: a.filename, mimeType: a.mimeType, size: a.blob.size, blob: a.blob, createdAt: t, checksum });
    }
    await db.collections.update(collectionId, { updatedAt: now() });
  });
  return item;
}

export async function deleteItem(itemId: string): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedDeleteItem(itemId);
  const item = await db.items.get(itemId);
  if (!item) return;
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    await db.attachments.where('itemId').equals(itemId).delete();
    await db.items.delete(itemId);
    const remaining = await db.items.where('collectionId').equals(item.collectionId).sortBy('position');
    await Promise.all(remaining.map((it, idx) => db.items.update(it.id, { position: idx })));
    await db.collections.update(item.collectionId, { updatedAt: now() });
  });
}

export async function moveItem(itemId: string, direction: -1 | 1): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedMoveItem(itemId, direction);
  const item = await db.items.get(itemId);
  if (!item) return;
  const siblings = await db.items.where('collectionId').equals(item.collectionId).sortBy('position');
  const idx = siblings.findIndex((s) => s.id === itemId);
  const swapIdx = idx + direction;
  if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
  const other = siblings[swapIdx];
  if (!other) return;
  const otherPos = other.position;
  const itemPos = item.position;
  await db.transaction('rw', db.items, db.collections, async () => {
    await db.items.update(item.id, { position: otherPos, updatedAt: now() });
    await db.items.update(other.id, { position: itemPos, updatedAt: now() });
    await db.collections.update(item.collectionId, { updatedAt: now() });
  });
}

export async function updateItemContent(itemId: string, content: string): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedUpdateItemContent(itemId, content);
  const item = await db.items.get(itemId);
  if (!item) return;
  await db.transaction('rw', db.items, db.collections, async () => {
    await db.items.update(itemId, { content, updatedAt: now() });
    await db.collections.update(item.collectionId, { updatedAt: now() });
  });
}

export async function deleteAllItemsInCollection(collectionId: string): Promise<number> {
  if (await resolveEncryptedStorageMode()) return encryptedDeleteAllItemsInCollection(collectionId);
  const items = await db.items.where('collectionId').equals(collectionId).toArray();
  if (!items.length) return 0;
  const itemIds = items.map((i) => i.id);
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    await db.attachments.where('itemId').anyOf(itemIds).delete();
    await db.items.where('collectionId').equals(collectionId).delete();
    await db.collections.update(collectionId, { updatedAt: now() });
  });
  return items.length;
}
