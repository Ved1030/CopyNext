import { db } from './db';
import type { Collection, CollectionWithStats } from '@/types';
import { now, uid } from '@/utils';
import { resolveEncryptedStorageMode } from './encryption-mode';
import { encryptedCreateCollection, encryptedDeleteCollection, encryptedDuplicateCollection, encryptedGetCollection, encryptedListCollections, encryptedRenameCollection, encryptedTouchCollection } from './encrypted.repository';

export async function listCollections(): Promise<CollectionWithStats[]> {
  if (await resolveEncryptedStorageMode()) return encryptedListCollections();
  const collections = await db.collections.orderBy('updatedAt').reverse().toArray();
  const itemCount = new Map<string, number>();
  const attachmentCount = new Map<string, number>();
  const bytes = new Map<string, number>();
  const itemToCollection = new Map<string, string>();
  await db.items.toCollection().each((item) => {
    itemCount.set(item.collectionId, (itemCount.get(item.collectionId) ?? 0) + 1);
    itemToCollection.set(item.id, item.collectionId);
  });
  await db.attachments.toCollection().each((attachment) => {
    const colId = itemToCollection.get(attachment.itemId);
    if (!colId) return;
    attachmentCount.set(colId, (attachmentCount.get(colId) ?? 0) + 1);
    bytes.set(colId, (bytes.get(colId) ?? 0) + (attachment.size || 0));
  });
  return collections.map((c) => ({
    ...c,
    itemCount: itemCount.get(c.id) ?? 0,
    attachmentCount: attachmentCount.get(c.id) ?? 0,
    totalBytes: bytes.get(c.id) ?? 0,
  }));
}

export async function getCollection(id: string): Promise<Collection | undefined> {
  if (await resolveEncryptedStorageMode()) return encryptedGetCollection(id);
  return db.collections.get(id);
}

export async function createCollection(name: string, description?: string): Promise<Collection> {
  if (await resolveEncryptedStorageMode()) return encryptedCreateCollection(name, description);
  const t = now();
  const collection: Collection = { id: uid('col'), name: name.trim(), description: description?.trim() || undefined, createdAt: t, updatedAt: t };
  await db.collections.add(collection);
  return collection;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedRenameCollection(id, name);
  await db.collections.update(id, { name: name.trim(), updatedAt: now() });
}

export async function deleteCollection(id: string): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedDeleteCollection(id);
  await db.transaction('rw', db.collections, db.items, db.attachments, async () => {
    const items = await db.items.where('collectionId').equals(id).toArray();
    const itemIds = items.map((i) => i.id);
    if (itemIds.length) await db.attachments.where('itemId').anyOf(itemIds).delete();
    await db.items.where('collectionId').equals(id).delete();
    await db.collections.delete(id);
  });
}

export async function duplicateCollection(id: string): Promise<Collection | undefined> {
  if (await resolveEncryptedStorageMode()) return encryptedDuplicateCollection(id);
  const source = await db.collections.get(id);
  if (!source) return undefined;
  const t = now();
  const newCollection: Collection = { ...source, id: uid('col'), name: `${source.name} (copy)`, createdAt: t, updatedAt: t };
  const items = await db.items.where('collectionId').equals(id).sortBy('position');
  const sourceItemIds = items.map((item) => item.id);
  const sourceAttachments = sourceItemIds.length ? await db.attachments.where('itemId').anyOf(sourceItemIds).toArray() : [];
  const attachmentsByItem = new Map<string, typeof sourceAttachments>();
  for (const attachment of sourceAttachments) {
    const list = attachmentsByItem.get(attachment.itemId) ?? [];
    list.push(attachment);
    attachmentsByItem.set(attachment.itemId, list);
  }
  await db.transaction('rw', db.collections, db.items, db.attachments, async () => {
    await db.collections.add(newCollection);
    for (const item of items) {
      const newItemId = uid('item');
      await db.items.add({ ...item, id: newItemId, collectionId: newCollection.id, createdAt: t, updatedAt: t });
      for (const a of attachmentsByItem.get(item.id) ?? []) {
        await db.attachments.add({ ...a, id: uid('att'), itemId: newItemId, createdAt: t, blob: a.blob });
      }
    }
  });
  return newCollection;
}

export async function touchCollection(id: string): Promise<void> {
  if (await resolveEncryptedStorageMode()) return encryptedTouchCollection(id);
  await db.collections.update(id, { updatedAt: now() });
}
