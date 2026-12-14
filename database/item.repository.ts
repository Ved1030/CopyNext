import { db } from './db';
import type { Attachment, CapturePayload, CollectionItem, ItemWithAttachments } from '@/types';
import { now, uid, dataBase64ToBlob, sha256Hex } from '@/utils';
import { touchCollection } from './collection.repository';

export async function listItems(collectionId: string): Promise<ItemWithAttachments[]> {
  const items = await db.items.where('collectionId').equals(collectionId).sortBy('position');
  const ids = items.map((i) => i.id);
  const atts = ids.length ? await db.attachments.where('itemId').anyOf(ids).toArray() : [];
  const byItem = new Map<string, Attachment[]>();
  for (const a of atts) {
    const arr = byItem.get(a.itemId) ?? [];
    arr.push(a);
    byItem.set(a.itemId, arr);
  }
  return items.map((item) => ({ ...item, attachments: byItem.get(item.id) ?? [] }));
}

async function addAttachments(itemId: string, createdAt: number, payload: CapturePayload) {
  for (const att of payload.attachments ?? []) {
    const blob = dataBase64ToBlob(att.dataBase64, att.mimeType);
    const checksum = att.checksum || await sha256Hex(blob);
    // dedupe within same item by checksum+mime+size
    const existing = await db.attachments.where('itemId').equals(itemId).toArray();
    if (existing.some((e) => e.checksum && e.checksum === checksum && e.size === blob.size)) continue;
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
    await touchCollection(collectionId);
  });
  return item;
}

export async function addItemsBulk(collectionId: string, payloads: CapturePayload[]): Promise<number> {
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
    await touchCollection(collectionId);
  });
  return payloads.length;
}

export async function addItemWithBlobs(
  collectionId: string,
  payload: Omit<CapturePayload, 'attachments'>,
  attachments: Array<{ filename: string; mimeType: string; blob: Blob; checksum?: string }>,
): Promise<CollectionItem> {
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
    for (const a of prepared) {
      const checksum = a.checksum;
      const existingAtts = await db.attachments.where('itemId').equals(item.id).toArray();
      if (existingAtts.some((e) => e.checksum && e.checksum === checksum && e.size === a.blob.size)) continue;
      await db.attachments.add({ id: uid('att'), itemId: item.id, filename: a.filename, mimeType: a.mimeType, size: a.blob.size, blob: a.blob, createdAt: t, checksum });
    }
    await touchCollection(collectionId);
  });
  return item;
}

export async function deleteItem(itemId: string): Promise<void> {
  const item = await db.items.get(itemId);
  if (!item) return;
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    await db.attachments.where('itemId').equals(itemId).delete();
    await db.items.delete(itemId);
    const remaining = await db.items.where('collectionId').equals(item.collectionId).sortBy('position');
    await Promise.all(remaining.map((it, idx) => db.items.update(it.id, { position: idx })));
    await touchCollection(item.collectionId);
  });
}

export async function moveItem(itemId: string, direction: -1 | 1): Promise<void> {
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
    await touchCollection(item.collectionId);
  });
}

export async function updateItemContent(itemId: string, content: string): Promise<void> {
  const item = await db.items.get(itemId);
  if (!item) return;
  await db.transaction('rw', db.items, db.collections, async () => {
    await db.items.update(itemId, { content, updatedAt: now() });
    await touchCollection(item.collectionId);
  });
}

export async function deleteAllItemsInCollection(collectionId: string): Promise<number> {
  const items = await db.items.where('collectionId').equals(collectionId).toArray();
  if (!items.length) return 0;
  const itemIds = items.map((i) => i.id);
  await db.transaction('rw', db.items, db.attachments, db.collections, async () => {
    await db.attachments.where('itemId').anyOf(itemIds).delete();
    await db.items.where('collectionId').equals(collectionId).delete();
    await touchCollection(collectionId);
  });
  return items.length;
}
