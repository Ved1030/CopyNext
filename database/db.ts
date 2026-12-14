import Dexie, { type Table } from 'dexie';
import type { Attachment, Collection, CollectionItem } from '@/types';

export class CopyNextDB extends Dexie {
  collections!: Table<Collection, string>;
  items!: Table<CollectionItem, string>;
  attachments!: Table<Attachment, string>;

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
  }
}

export const db = new CopyNextDB();
