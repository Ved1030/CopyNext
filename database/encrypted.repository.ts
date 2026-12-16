import { db } from './db';
import { isEncryptedStorageEnabled, assertEncryptedStorageEnabled } from './encryption-mode';
import type { EncryptedAttachmentPayload, EncryptedAttachmentRecord, EncryptedCollectionPayload, EncryptedCollectionRecord, EncryptedItemPayload, EncryptedItemRecord, EncryptionActivationRecord, EncryptionMigrationRecord } from './encrypted-types';
import type { Attachment, AttachmentMetadata, CapturePayload, Collection, CollectionItem, CollectionWithStats, ItemWithAttachments } from '@/types';
import { EncryptionService, IndexedDbKeyVault, inspectStorageState, KeyManager, type StorageStateSnapshot } from '@/services/crypto';
import { now, sha256Hex, uid } from '@/utils';

const BATCH_SIZE = 25;
const LEASE_MS = 30_000;
let servicePromise: Promise<EncryptionService> | null = null;

function collectionContext(id: string, generation = 0) { return { recordType: 'collection' as const, recordId: id, field: 'payload', generation }; }
function itemContext(item: Pick<EncryptedItemRecord, 'id' | 'collectionId'>, generation = 0) { return { recordType: 'item' as const, recordId: item.id, field: 'payload', collectionId: item.collectionId, generation }; }
function attachmentContext(attachment: Pick<EncryptedAttachmentRecord, 'id' | 'itemId'>, collectionId: string, field: 'metadata' | 'blob', generation = 0) {
  return { recordType: 'attachment' as const, recordId: attachment.id, field, parentId: attachment.itemId, collectionId, generation };
}

async function actualStorageState() {
  const [plainCollections, plainItems, plainAttachments, encryptedCollections, encryptedItems, encryptedAttachments, encryptedPending, migration] = await Promise.all([
    db.collections.count(), db.items.count(), db.attachments.count(), db.encryptedCollections.count(), db.encryptedItems.count(), db.encryptedAttachments.count(), db.encryptedPending.count(), db.encryptionMeta.get('migration'),
  ]);
  let activeKeyCount = 0;
  let readable = true;
  try { if (await new IndexedDbKeyVault().getActive()) activeKeyCount = 1; } catch { readable = false; }
  const records = [
    ...Array.from({ length: Math.min(plainCollections + plainItems + plainAttachments, 1) }, () => ({ representation: 'plaintext' as const })),
    ...Array.from({ length: Math.min(encryptedCollections + encryptedItems + encryptedAttachments + encryptedPending, 1) }, () => ({ representation: 'encrypted' as const })),
  ];
  const snapshot: StorageStateSnapshot = { primaryDatabasePresent: true, records, migration: migration?.state === 'running' ? 'active' : 'none', keyVault: { activeKeyCount, readable } };
  return inspectStorageState(snapshot);
}

async function encryptionService() {
  assertEncryptedStorageEnabled();
  if (!servicePromise) {
    const manager = new KeyManager();
    const state = (await actualStorageState()).state;
    await manager.initialize(state);
    servicePromise = Promise.resolve(new EncryptionService(manager));
  }
  return servicePromise;
}

export function resetEncryptedRepositoryForIsolatedTest(): void { servicePromise = null; }

async function decryptCollection(record: EncryptedCollectionRecord): Promise<Collection> {
  const payload = await (await encryptionService()).decryptStructured<EncryptedCollectionPayload>(record.payload, collectionContext(record.id, record.payload.generation));
  return { id: record.id, createdAt: record.createdAt, updatedAt: record.updatedAt, ...payload };
}

async function decryptItem(record: EncryptedItemRecord): Promise<CollectionItem> {
  const payload = await (await encryptionService()).decryptStructured<EncryptedItemPayload>(record.payload, itemContext(record, record.payload.generation));
  return { id: record.id, collectionId: record.collectionId, position: record.position, createdAt: record.createdAt, updatedAt: record.updatedAt, ...payload };
}

export async function encryptedGetItemsByIds(ids: string[]): Promise<CollectionItem[]> {
  const records = (await db.encryptedItems.bulkGet(ids)).filter(Boolean) as EncryptedItemRecord[];
  return Promise.all(records.map(decryptItem));
}

async function decryptAttachmentMetadata(record: EncryptedAttachmentRecord, collectionId: string): Promise<AttachmentMetadata> {
  const payload = await (await encryptionService()).decryptStructured<EncryptedAttachmentPayload>(record.metadata, attachmentContext(record, collectionId, 'metadata', record.metadata.generation));
  return { id: record.id, itemId: record.itemId, createdAt: record.createdAt, size: record.size, ...payload };
}

async function encryptCollection(collection: Collection, generation = 0): Promise<EncryptedCollectionRecord> {
  const service = await encryptionService();
  return { id: collection.id, createdAt: collection.createdAt, updatedAt: collection.updatedAt, payload: await service.encryptStructured({ name: collection.name, description: collection.description }, collectionContext(collection.id, generation)) };
}

async function encryptItem(item: CollectionItem, generation = 0): Promise<EncryptedItemRecord> {
  const service = await encryptionService();
  const { id, collectionId, position, createdAt, updatedAt, ...payload } = item;
  return { id, collectionId, position, createdAt, updatedAt, payload: await service.encryptStructured(payload, itemContext({ id, collectionId }, generation)) };
}

async function encryptAttachment(attachment: Attachment, collectionId: string, generation = 0): Promise<EncryptedAttachmentRecord> {
  const service = await encryptionService();
  const { id, itemId, createdAt, size, blob, ...metadata } = attachment;
  const shell = { id, itemId };
  return {
    id, itemId, createdAt, size,
    metadata: await service.encryptStructured(metadata, attachmentContext(shell, collectionId, 'metadata', generation)),
    bytes: await service.encryptBytes(await blob.arrayBuffer(), attachmentContext(shell, collectionId, 'blob', generation)),
  };
}

async function collectionIdForItem(itemId: string): Promise<string> {
  const item = await db.encryptedItems.get(itemId);
  if (!item) throw new Error('Encrypted item relationship is missing.');
  return item.collectionId;
}

export async function encryptedListCollections(): Promise<CollectionWithStats[]> {
  const records = await db.encryptedCollections.orderBy('updatedAt').reverse().toArray();
  const collections = await Promise.all(records.map(decryptCollection));
  const items = await db.encryptedItems.toArray();
  const attachments = await db.encryptedAttachments.toArray();
  const itemCounts = new Map<string, number>();
  const attachmentCounts = new Map<string, number>();
  const bytes = new Map<string, number>();
  for (const item of items) itemCounts.set(item.collectionId, (itemCounts.get(item.collectionId) ?? 0) + 1);
  for (const attachment of attachments) {
    const item = items.find((value) => value.id === attachment.itemId);
    if (!item) continue;
    attachmentCounts.set(item.collectionId, (attachmentCounts.get(item.collectionId) ?? 0) + 1);
    bytes.set(item.collectionId, (bytes.get(item.collectionId) ?? 0) + attachment.size);
  }
  return collections.map((collection) => ({ ...collection, itemCount: itemCounts.get(collection.id) ?? 0, attachmentCount: attachmentCounts.get(collection.id) ?? 0, totalBytes: bytes.get(collection.id) ?? 0 }));
}

export async function encryptedGetCollection(id: string): Promise<Collection | undefined> { const record = await db.encryptedCollections.get(id); return record ? decryptCollection(record) : undefined; }

export async function encryptedCreateCollection(name: string, description?: string): Promise<Collection> {
  const t = now();
  const collection = { id: uid('col'), name: name.trim(), description: description?.trim() || undefined, createdAt: t, updatedAt: t } satisfies Collection;
  await db.encryptedCollections.add(await encryptCollection(collection));
  return collection;
}

export async function encryptedRenameCollection(id: string, name: string): Promise<void> {
  const existing = await db.encryptedCollections.get(id); if (!existing) return;
  const collection = await decryptCollection(existing);
  collection.name = name.trim(); collection.updatedAt = now();
  await db.encryptedCollections.put(await encryptCollection(collection, existing.payload.generation + 1));
}

export async function encryptedDeleteCollection(id: string): Promise<void> {
  await db.transaction('rw', db.encryptedCollections, db.encryptedItems, db.encryptedAttachments, async () => {
    const items = await db.encryptedItems.where('collectionId').equals(id).toArray();
    const ids = items.map((item) => item.id);
    if (ids.length) await db.encryptedAttachments.where('itemId').anyOf(ids).delete();
    await db.encryptedItems.where('collectionId').equals(id).delete();
    await db.encryptedCollections.delete(id);
  });
}

export async function encryptedDuplicateCollection(id: string): Promise<Collection | undefined> {
  const source = await encryptedGetCollection(id); if (!source) return undefined;
  const t = now();
  const collection = { ...source, id: uid('col'), name: `${source.name} (copy)`, createdAt: t, updatedAt: t };
  const items = await encryptedListItems(id);
  const attachments = await db.encryptedAttachments.toArray();
  const sourceAttachmentIds = new Set(attachments.filter((attachment) => items.some((item) => item.id === attachment.itemId)).map((attachment) => attachment.id));
  const attachmentRecords = attachments.filter((attachment) => sourceAttachmentIds.has(attachment.id));
  const newItems: EncryptedItemRecord[] = [];
  const newAttachments: EncryptedAttachmentRecord[] = [];
  for (const item of items) {
    const newItem = { ...item, id: uid('item'), collectionId: collection.id, createdAt: t, updatedAt: t };
    newItems.push(await encryptItem(newItem));
    for (const record of attachmentRecords.filter((attachment) => attachment.itemId === item.id)) {
      const metadata = await decryptAttachmentMetadata(record, id);
      const bytes = await (await encryptionService()).decryptBytes(record.bytes, attachmentContext(record, id, 'blob', record.bytes.generation));
      newAttachments.push(await encryptAttachment({ ...metadata, id: uid('att'), itemId: newItem.id, createdAt: t, size: bytes.byteLength, blob: new Blob([bytes], { type: metadata.mimeType }) }, collection.id));
    }
  }
  const encryptedCollection = await encryptCollection(collection);
  await db.transaction('rw', db.encryptedCollections, db.encryptedItems, db.encryptedAttachments, async () => {
    await db.encryptedCollections.add(encryptedCollection);
    await db.encryptedItems.bulkAdd(newItems);
    await db.encryptedAttachments.bulkAdd(newAttachments);
  });
  return collection;
}

export async function encryptedTouchCollection(id: string): Promise<void> {
  const record = await db.encryptedCollections.get(id); if (!record) return;
  const collection = await decryptCollection(record); collection.updatedAt = now();
  await db.encryptedCollections.put(await encryptCollection(collection, record.payload.generation + 1));
}

export async function encryptedListItems(collectionId: string): Promise<ItemWithAttachments[]> {
  const records = await db.encryptedItems.where('collectionId').equals(collectionId).sortBy('position');
  const items = await Promise.all(records.map(decryptItem));
  if (!items.length) return [];
  const byItem = new Map<string, AttachmentMetadata[]>();
  const attachments = await db.encryptedAttachments.where('itemId').anyOf(items.map((item) => item.id)).toArray();
  await Promise.all(attachments.map(async (attachment) => {
    const metadata = await decryptAttachmentMetadata(attachment, collectionId);
    const list = byItem.get(attachment.itemId) ?? []; list.push(metadata); byItem.set(attachment.itemId, list);
  }));
  return items.map((item) => ({ ...item, attachments: byItem.get(item.id) ?? [] }));
}

export async function encryptedAddItem(collectionId: string, payload: CapturePayload): Promise<CollectionItem> {
  const position = await db.encryptedItems.where('collectionId').equals(collectionId).count();
  const t = now();
  const item: CollectionItem = { id: uid('item'), collectionId, type: payload.type, content: payload.content ?? '', role: payload.role, sourcePlatform: payload.sourcePlatform, sourceUrl: payload.sourceUrl, sourceTitle: payload.sourceTitle, sourceMessageId: payload.sourceMessageId, position, createdAt: t, updatedAt: t };
  return encryptItemWithBlobs(collectionId, item, (payload.attachments ?? []).map((a) => { const bytes = decodeBase64(a.dataBase64); const copy = new Uint8Array(bytes.byteLength); copy.set(bytes); return { filename: a.filename, mimeType: a.mimeType, blob: new Blob([copy.buffer], { type: a.mimeType }), checksum: a.checksum }; }));
}

function decodeBase64(value: string): Uint8Array { const binary = atob(value); const bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i); return bytes; }

async function encryptItemWithBlobs(collectionId: string, item: CollectionItem, attachments: Array<{ filename: string; mimeType: string; blob: Blob; checksum?: string }>): Promise<CollectionItem> {
  const prepared: Attachment[] = [];
  const seen = new Set<string>();
  for (const attachment of attachments) {
    const checksum = attachment.checksum || await sha256Hex(attachment.blob);
    const key = `${checksum}:${attachment.blob.size}`; if (seen.has(key)) continue; seen.add(key);
    prepared.push({ id: uid('att'), itemId: item.id, filename: attachment.filename, mimeType: attachment.mimeType, size: attachment.blob.size, blob: attachment.blob, createdAt: item.createdAt, checksum });
  }
  const encryptedItem = await encryptItem(item);
  const encryptedAttachments = await Promise.all(prepared.map((attachment) => encryptAttachment(attachment, collectionId)));
  await db.transaction('rw', db.encryptedItems, db.encryptedAttachments, db.encryptedCollections, async () => {
    await db.encryptedItems.add(encryptedItem); await db.encryptedAttachments.bulkAdd(encryptedAttachments);
  });
  await encryptedTouchCollection(collectionId);
  return item;
}

export async function encryptedAddItemsBulk(collectionId: string, payloads: CapturePayload[]): Promise<number> { for (const payload of payloads) await encryptedAddItem(collectionId, payload); return payloads.length; }

export async function encryptedAddItemWithBlobs(collectionId: string, payload: Omit<CapturePayload, 'attachments'>, attachments: Array<{ filename: string; mimeType: string; blob: Blob; checksum?: string }>): Promise<CollectionItem> {
  const position = await db.encryptedItems.where('collectionId').equals(collectionId).count();
  const t = now();
  const item: CollectionItem = { id: uid('item'), collectionId, type: payload.type, content: payload.content ?? '', role: payload.role, sourcePlatform: payload.sourcePlatform, sourceUrl: payload.sourceUrl, sourceTitle: payload.sourceTitle, sourceMessageId: payload.sourceMessageId, position, createdAt: t, updatedAt: t };
  return encryptItemWithBlobs(collectionId, item, attachments);
}

export async function encryptedGetAttachment(id: string): Promise<Attachment | undefined> {
  const record = await db.encryptedAttachments.get(id); if (!record) return undefined;
  const collectionId = await collectionIdForItem(record.itemId);
  const metadata = await decryptAttachmentMetadata(record, collectionId);
  const bytes = await (await encryptionService()).decryptBytes(record.bytes, attachmentContext(record, collectionId, 'blob', record.bytes.generation));
  return { ...metadata, blob: new Blob([bytes], { type: metadata.mimeType }) };
}

export async function encryptedListAttachmentsForItem(itemId: string): Promise<Attachment[]> { const records = await db.encryptedAttachments.where('itemId').equals(itemId).toArray(); await collectionIdForItem(itemId); return Promise.all(records.map(async (record) => (await encryptedGetAttachment(record.id))!)); }
export async function encryptedDeleteAttachment(id: string): Promise<void> { const record = await db.encryptedAttachments.get(id); if (!record) return; const item = await db.encryptedItems.get(record.itemId); await db.encryptedAttachments.delete(id); if (item) await encryptedTouchCollection(item.collectionId); }
export async function encryptedGetStorageUsage(): Promise<{ bytes: number; collections: number; items: number; attachments: number }> { const [collections, items, attachments] = await Promise.all([db.encryptedCollections.count(), db.encryptedItems.count(), db.encryptedAttachments.toArray()]); return { bytes: attachments.reduce((sum, item) => sum + item.size, 0), collections, items, attachments: attachments.length }; }
export async function encryptedClearAllData(): Promise<void> {
  await db.transaction('rw', db.encryptedCollections, db.encryptedItems, db.encryptedAttachments, db.encryptedPending, db.encryptionMeta, async () => {
    await db.encryptedAttachments.clear(); await db.encryptedItems.clear(); await db.encryptedCollections.clear(); await db.encryptedPending.clear();
    await db.encryptionMeta.delete('migration');
  });
}

export async function encryptedSetPendingCapture(capture: CapturePayload): Promise<void> {
  const current = await db.encryptedPending.get('pending');
  const service = await encryptionService();
  const payload = await service.encryptStructured(capture, { recordType: 'item', recordId: 'pending-capture', field: 'payload', generation: current?.payload.generation ? current.payload.generation + 1 : 0 });
  await db.encryptedPending.put({ id: 'pending', payload, updatedAt: now() });
}

export async function encryptedGetPendingCapture(): Promise<CapturePayload | undefined> {
  const record = await db.encryptedPending.get('pending'); if (!record) return undefined;
  return (await encryptionService()).decryptStructured<CapturePayload>(record.payload, { recordType: 'item', recordId: 'pending-capture', field: 'payload', generation: record.payload.generation });
}

export async function encryptedClearPendingCapture(): Promise<void> { await db.encryptedPending.delete('pending'); }

export async function encryptedDeleteItem(itemId: string): Promise<void> {
  const item = await db.encryptedItems.get(itemId); if (!item) return;
  await db.transaction('rw', db.encryptedItems, db.encryptedAttachments, async () => { await db.encryptedAttachments.where('itemId').equals(itemId).delete(); await db.encryptedItems.delete(itemId); });
  const remaining = await db.encryptedItems.where('collectionId').equals(item.collectionId).sortBy('position');
  await db.transaction('rw', db.encryptedItems, async () => { for (const [index, sibling] of remaining.entries()) await db.encryptedItems.update(sibling.id, { position: index }); });
  await encryptedTouchCollection(item.collectionId);
}

export async function encryptedDeleteAllItemsInCollection(collectionId: string): Promise<number> {
  const items = await db.encryptedItems.where('collectionId').equals(collectionId).toArray();
  if (!items.length) return 0;
  const itemIds = items.map((item) => item.id);
  await db.transaction('rw', db.encryptedItems, db.encryptedAttachments, async () => {
    await db.encryptedAttachments.where('itemId').anyOf(itemIds).delete();
    await db.encryptedItems.where('collectionId').equals(collectionId).delete();
  });
  await encryptedTouchCollection(collectionId);
  return items.length;
}

export async function encryptedMoveItem(itemId: string, direction: -1 | 1): Promise<void> {
  const item = await db.encryptedItems.get(itemId); if (!item) return;
  const siblings = await db.encryptedItems.where('collectionId').equals(item.collectionId).sortBy('position');
  const index = siblings.findIndex((sibling) => sibling.id === itemId); const swapIndex = index + direction;
  if (index < 0 || swapIndex < 0 || swapIndex >= siblings.length) return;
  const other = siblings[swapIndex]!;
  await db.transaction('rw', db.encryptedItems, async () => { await db.encryptedItems.update(item.id, { position: other.position, updatedAt: now() }); await db.encryptedItems.update(other.id, { position: item.position, updatedAt: now() }); });
  await encryptedTouchCollection(item.collectionId);
}

export async function encryptedUpdateItemContent(itemId: string, content: string): Promise<void> {
  const record = await db.encryptedItems.get(itemId); if (!record) return;
  const item = await decryptItem(record); item.content = content; item.updatedAt = now();
  await db.encryptedItems.put(await encryptItem(item, record.payload.generation + 1));
  await encryptedTouchCollection(item.collectionId);
}

export async function migratePlaintextToEncrypted(options: { batchSize?: number; failAfter?: number } = {}): Promise<EncryptionMigrationRecord> {
  assertEncryptedStorageEnabled();
  const batchSize = options.batchSize ?? BATCH_SIZE;
  // Establish or recover the authoritative key before publishing an active
  // migration marker. A fresh legacy database may create its first key here;
  // once the marker exists, an unknown/mixed state must fail closed.
  await encryptionService();
  const owner = uid('migration');
  const existing = await db.encryptionMeta.get('migration') as EncryptionMigrationRecord | undefined;
  const priorActivation = await db.encryptionMeta.get('activation') as EncryptionActivationRecord | undefined;
  if (priorActivation?.state === 'encrypted') {
    if (await db.collections.count() + await db.items.count() + await db.attachments.count() > 0) throw new Error('Encrypted storage is active but plaintext records remain; refusing migration or overwrite.');
    return { id: 'migration', state: 'complete', collectionsDone: await db.encryptedCollections.count(), itemsDone: await db.encryptedItems.count(), attachmentsDone: await db.encryptedAttachments.count(), updatedAt: now() };
  }
  if (existing?.state === 'running' && (existing.leaseUntil ?? 0) > Date.now()) throw new Error('Encrypted storage migration is already running.');
  const progress: EncryptionMigrationRecord = { id: 'migration', state: 'running', owner, leaseUntil: Date.now() + LEASE_MS, collectionsDone: existing?.collectionsDone ?? 0, itemsDone: existing?.itemsDone ?? 0, attachmentsDone: existing?.attachmentsDone ?? 0, updatedAt: now() };
  const migratingActivation: EncryptionActivationRecord = { id: 'activation', state: 'migrating', formatVersion: 2, owner, leaseUntil: progress.leaseUntil, activatedAt: priorActivation?.activatedAt ?? now(), updatedAt: now() };
  await db.transaction('rw', db.encryptionMeta, async () => {
    const current = await db.encryptionMeta.get('migration') as EncryptionMigrationRecord | undefined;
    if (current?.state === 'running' && (current.leaseUntil ?? 0) > Date.now()) throw new Error('Encrypted storage migration is already running.');
    await db.encryptionMeta.put(progress);
    await db.encryptionMeta.put(migratingActivation);
  });
  let processed = 0;
  try {
    const collections = await db.collections.toArray();
    for (let offset = 0; offset < collections.length; offset += batchSize) {
      for (const collection of collections.slice(offset, offset + batchSize)) { if (!await db.encryptedCollections.get(collection.id)) await db.encryptedCollections.add(await encryptCollection(collection)); progress.collectionsDone++; if (++processed === options.failAfter) throw new Error('Synthetic migration interruption.'); }
      progress.leaseUntil = Date.now() + LEASE_MS; progress.updatedAt = now(); await db.encryptionMeta.put(progress);
    }
    const items = await db.items.toArray();
    for (let offset = 0; offset < items.length; offset += batchSize) {
      for (const item of items.slice(offset, offset + batchSize)) { if (!await db.encryptedItems.get(item.id)) await db.encryptedItems.add(await encryptItem(item)); progress.itemsDone++; if (++processed === options.failAfter) throw new Error('Synthetic migration interruption.'); }
      progress.leaseUntil = Date.now() + LEASE_MS; progress.updatedAt = now(); await db.encryptionMeta.put(progress);
    }
    const attachments = await db.attachments.toArray();
    for (let offset = 0; offset < attachments.length; offset += batchSize) {
      for (const attachment of attachments.slice(offset, offset + batchSize)) { if (!await db.encryptedAttachments.get(attachment.id)) { const item = await db.items.get(attachment.itemId); if (!item) throw new Error('Attachment relationship is missing.'); await db.encryptedAttachments.add(await encryptAttachment(attachment, item.collectionId)); } progress.attachmentsDone++; if (++processed === options.failAfter) throw new Error('Synthetic migration interruption.'); }
      progress.leaseUntil = Date.now() + LEASE_MS; progress.updatedAt = now(); await db.encryptionMeta.put(progress);
    }
    const [plainCounts, encryptedCounts] = await Promise.all([[await db.collections.count(), await db.items.count(), await db.attachments.count()], [await db.encryptedCollections.count(), await db.encryptedItems.count(), await db.encryptedAttachments.count()]]);
    if (plainCounts.some((count, index) => count !== encryptedCounts[index])) throw new Error('Migration verification count mismatch.');
    for (const collection of collections) {
      const encrypted = await db.encryptedCollections.get(collection.id); if (!encrypted) throw new Error('Migration verification collection missing.');
      const restored = await decryptCollection(encrypted);
      if (restored.id !== collection.id || restored.name !== collection.name || restored.description !== collection.description || restored.createdAt !== collection.createdAt || restored.updatedAt !== collection.updatedAt) throw new Error('Migration verification collection mismatch.');
    }
    for (const item of items) {
      const encrypted = await db.encryptedItems.get(item.id); if (!encrypted) throw new Error('Migration verification item missing.');
      const restored = await decryptItem(encrypted);
      const itemFields: Array<keyof CollectionItem> = ['id', 'collectionId', 'position', 'createdAt', 'updatedAt', 'type', 'content', 'role', 'sourcePlatform', 'sourceUrl', 'sourceTitle', 'sourceMessageId'];
      const mismatchedFields = itemFields.filter((field) => restored[field] !== item[field]);
      if (mismatchedFields.length) throw new Error(`Migration verification item mismatch (${mismatchedFields.join(',')}).`);
      if (!collections.some((collection) => collection.id === item.collectionId)) throw new Error('Migration verification item relationship missing.');
    }
    for (const attachment of attachments) {
      const encrypted = await db.encryptedAttachments.get(attachment.id); if (!encrypted) throw new Error('Migration verification attachment missing.');
      const item = await db.items.get(attachment.itemId); if (!item) throw new Error('Migration verification relationship missing.');
      if (!items.some((candidate) => candidate.id === attachment.itemId && candidate.collectionId === item.collectionId)) throw new Error('Migration verification attachment relationship mismatch.');
      const metadata = await decryptAttachmentMetadata(encrypted, item.collectionId);
      if (metadata.id !== attachment.id || metadata.itemId !== attachment.itemId || metadata.filename !== attachment.filename || metadata.mimeType !== attachment.mimeType || metadata.size !== attachment.size || metadata.checksum !== attachment.checksum) throw new Error('Migration verification attachment metadata mismatch.');
      const restored = await (await encryptionService()).decryptBytes(encrypted.bytes, attachmentContext(encrypted, item.collectionId, 'blob', encrypted.bytes.generation));
      const original = new Uint8Array(await attachment.blob.arrayBuffer());
      if (restored.byteLength !== original.byteLength || !new Uint8Array(restored).every((value, index) => value === original[index])) throw new Error('Migration verification attachment bytes mismatch.');
    }
    const completeActivation: EncryptionActivationRecord = { ...migratingActivation, state: 'encrypted', owner: undefined, leaseUntil: undefined, updatedAt: now() };
    await db.transaction('rw', db.collections, db.items, db.attachments, db.encryptionMeta, async () => {
      const current = await db.encryptionMeta.get('activation') as EncryptionActivationRecord | undefined;
      if (current?.state !== 'migrating' || current.owner !== owner) throw new Error('Migration ownership changed before plaintext removal.');
      await db.collections.clear(); await db.items.clear(); await db.attachments.clear();
      await db.encryptionMeta.put({ ...progress, state: 'complete', owner: undefined, leaseUntil: undefined, updatedAt: now() });
      await db.encryptionMeta.put(completeActivation);
    });
    return { ...progress, state: 'complete', owner: undefined, leaseUntil: undefined, updatedAt: now() };
  } catch (error) {
    const failed = { ...progress, state: 'failed' as const, lastError: error instanceof Error ? error.message : 'Migration failed.', owner: undefined, leaseUntil: undefined, updatedAt: now() };
    await db.transaction('rw', db.encryptionMeta, async () => {
      await db.encryptionMeta.put(failed);
      await db.encryptionMeta.put({ ...migratingActivation, owner: undefined, leaseUntil: 0, updatedAt: now() });
    });
    throw error;
  }
}
