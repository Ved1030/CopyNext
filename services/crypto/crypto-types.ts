// v1 used base64 strings. v2 is deliberately a new format so old envelopes
// cannot be silently reinterpreted as binary records.
export const ENCRYPTED_ENVELOPE_FORMAT = 'cliprelay.enc.v2' as const;
export const ENCRYPTED_ALGORITHM = 'AES-GCM-256' as const;
export const ENCRYPTED_AAD_VERSION = 1 as const;
export const AES_GCM_IV_BYTES = 12;
export const AES_GCM_TAG_BITS = 128;
export const AES_GCM_TAG_BYTES = AES_GCM_TAG_BITS / 8;
export const AES_GCM_KEY_BITS = 256;
export const DEFAULT_KEY_ENCRYPTION_LIMIT = 2 ** 24;
export const MAX_ENVELOPE_CIPHERTEXT_BYTES = 50 * 1024 * 1024 + AES_GCM_TAG_BYTES;

export type EncryptionStorageState = 'fresh' | 'legacy-plaintext' | 'encrypted' | 'mixed' | 'unknown';
export type CryptoRecordType = 'collection' | 'item' | 'attachment';

export interface EncryptionRecordContext {
  recordType: CryptoRecordType;
  recordId: string;
  field: string;
  parentId?: string;
  collectionId?: string;
  generation: number;
}

export interface CanonicalAadContext extends EncryptionRecordContext {
  format: typeof ENCRYPTED_ENVELOPE_FORMAT;
  aadVersion: typeof ENCRYPTED_AAD_VERSION;
  keyId: string;
}

export interface EncryptedEnvelopeV2 {
  format: typeof ENCRYPTED_ENVELOPE_FORMAT;
  algorithm: typeof ENCRYPTED_ALGORITHM;
  keyId: string;
  iv: ArrayBuffer;
  aadVersion: typeof ENCRYPTED_AAD_VERSION;
  ciphertextAndTag: ArrayBuffer;
  ciphertextByteLength: number;
  generation: number;
}

export interface KeyVaultRecord {
  keyId: string;
  cryptoKey: CryptoKey;
  formatVersion: 1;
  algorithm: typeof ENCRYPTED_ALGORITHM;
  usages: readonly ['encrypt', 'decrypt'];
  extractable: false;
  status: 'active';
  createdAt: number;
  encryptionCount: number;
  encryptionLimit: number;
}
