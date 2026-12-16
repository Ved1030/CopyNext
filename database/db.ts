import Dexie, { type Table } from 'dexie';
import type { Attachment, Collection, CollectionItem } from '@/types';
import type { EncryptedAttachmentRecord, EncryptedCollectionRecord, EncryptedItemRecord, EncryptedPendingCaptureRecord, EncryptionMetaRecord } from './encrypted-types';

export class CopyNextDB extends Dexie {
  collections!: Table<Collection, string>;
  items!: Table<CollectionItem, string>;
  attachments!: Table<Attachment, string>;
  encryptedCollections!: Table<EncryptedCollectionRecord, string>;
  encryptedItems!: Table<EncryptedItemRecord, string>;
  encryptedAttachments!: Table<EncryptedAttachmentRecord, string>;
  encryptionMeta!: Table<EncryptionMetaRecord, string>;
  encryptedPending!: Table<EncryptedPendingCaptureRecord, string>;

  constructor() {
    super('copynext');
    this.version(1).stores({
      collections: 'id, name, updatedAt, createdAt',
      items: 'id, collectionId, position, updatedAt, createdAt, type',
      attachments: 'id, itemId, createdAt, mimeType',
    });
    // v2: add sourceMessageId/checksum indexes (non-destructive)
    this.version(2).stores({
      collections: 'id, name, updatedAt, createdAt',
      items: 'id, collectionId, position, updatedAt, createdAt, type, sourceMessageId',
      attachments: 'id, itemId, createdAt, mimeType, checksum',
    });
    this.version(3).stores({
      collections: 'id, name, updatedAt, createdAt',
      items: 'id, collectionId, position, updatedAt, createdAt, type, sourceMessageId',
      attachments: 'id, itemId, createdAt, mimeType, checksum',
      encryptedCollections: 'id, updatedAt, createdAt',
      encryptedItems: 'id, collectionId, position, updatedAt, createdAt',
      encryptedAttachments: 'id, itemId, createdAt, size',
      encryptionMeta: 'id, state, updatedAt',
      encryptedPending: 'id, updatedAt',
    });
    // v4: repair databases created by an earlier v3 candidate that may have
    // opened with only a subset of the encryption stores. Re-declaring every
    // store is idempotent for complete v3 databases and creates only missing
    // stores for partial v3 databases; no user records are cleared.
    this.version(4).stores({
      collections: 'id, name, updatedAt, createdAt',
      items: 'id, collectionId, position, updatedAt, createdAt, type, sourceMessageId',
      attachments: 'id, itemId, createdAt, mimeType, checksum',
      encryptedCollections: 'id, updatedAt, createdAt',
      encryptedItems: 'id, collectionId, position, updatedAt, createdAt',
      encryptedAttachments: 'id, itemId, createdAt, size',
      encryptionMeta: 'id, state, updatedAt',
      encryptedPending: 'id, updatedAt',
    });
  }
}

export const db = new CopyNextDB();
