import type { EncryptedEnvelopeV2 } from '@/services/crypto';
import type { ItemType, MessageRole, PlatformId } from '@/types';

export interface EncryptedCollectionRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  payload: EncryptedEnvelopeV2;
}

export interface EncryptedItemRecord {
  id: string;
  collectionId: string;
  position: number;
  createdAt: number;
  updatedAt: number;
  payload: EncryptedEnvelopeV2;
}

export interface EncryptedAttachmentRecord {
  id: string;
  itemId: string;
  createdAt: number;
  size: number;
  metadata: EncryptedEnvelopeV2;
  bytes: EncryptedEnvelopeV2;
}

export interface EncryptedCollectionPayload { name: string; description?: string; }
export interface EncryptedItemPayload {
  type: ItemType;
  content: string;
  role?: MessageRole;
  sourcePlatform?: PlatformId | string;
  sourceUrl?: string;
  sourceTitle?: string;
  sourceMessageId?: string;
}
export interface EncryptedAttachmentPayload {
  filename: string;
  mimeType: string;
  checksum?: string;
  width?: number;
  height?: number;
}

export interface EncryptionMigrationRecord {
  id: 'migration';
  state: 'idle' | 'running' | 'complete' | 'failed';
  owner?: string;
  leaseUntil?: number;
  collectionsDone: number;
  itemsDone: number;
  attachmentsDone: number;
  lastError?: string;
  updatedAt: number;
}

export interface EncryptionActivationRecord {
  id: 'activation';
  state: 'migrating' | 'encrypted';
  formatVersion: 2;
  owner?: string;
  leaseUntil?: number;
  activatedAt: number;
  updatedAt: number;
}

export type EncryptionMetaRecord = EncryptionMigrationRecord | EncryptionActivationRecord;

export interface EncryptedPendingCaptureRecord {
  id: 'pending';
  payload: EncryptedEnvelopeV2;
  updatedAt: number;
}
