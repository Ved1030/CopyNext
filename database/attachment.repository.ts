import { db } from './db';
import type { Attachment } from '@/types';
import { resolveEncryptedStorageMode } from './encryption-mode';
import { encryptedClearAllData, encryptedDeleteAttachment, encryptedGetAttachment, encryptedGetStorageUsage, encryptedListAttachmentsForItem } from './encrypted.repository';

export async function getAttachment(id: string): Promise<Attachment | undefined> {
  if (await resolveEncryptedStorageMode()) return encryptedGetAttachment(id);
  return db.attachments.get(id);
}

export async function listAttachmentsForItem(itemId: string): Promise<Attachment[]> {
  if (await resolveEncryptedStorageMode()) return encryptedListAttachmentsForItem(itemId);
  return db.attachments.where('itemId').equals(itemId).toArray();
}

export async function deleteAttachment(id: string): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedDeleteAttachment(id);
  const att = await db.attachments.get(id);
  if (!att) return;
  const item = await db.items.get(att.itemId);
  await db.transaction('rw', db.attachments, db.collections, async () => {
    await db.attachments.delete(id);
    if (item) await db.collections.update(item.collectionId, { updatedAt: Date.now() });
  });
}

export async function getStorageUsage(): Promise<{ bytes: number; collections: number; items: number; attachments: number }> {
  if (await resolveEncryptedStorageMode()) return encryptedGetStorageUsage();
  const [collections, items] = await Promise.all([db.collections.count(), db.items.count()]);
  let bytes = 0;
  let attachments = 0;
  await db.attachments.toCollection().each((attachment) => {
    attachments += 1;
    bytes += attachment.size || attachment.blob?.size || 0;
  });
  return { bytes, collections, items, attachments };
}

export async function clearAllData(): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedClearAllData();
  await db.transaction('rw', db.collections, db.items, db.attachments, async () => {
    await db.attachments.clear();
    await db.items.clear();
    await db.collections.clear();
  });
}
