import { canonicalAadBytes, contextForKey } from './aad';
import { cryptoError } from './crypto-errors';
import { createEnvelope, envelopeBytes, validateEnvelope } from './encrypted-envelope';
import { KeyManager } from './key-manager';
import type { EncryptionRecordContext, EncryptionStorageState, EncryptedEnvelopeV2 } from './crypto-types';
import { AES_GCM_TAG_BITS, AES_GCM_IV_BYTES } from './crypto-types';

function cryptoApi(): Crypto {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues) throw cryptoError('CRYPTO_UNAVAILABLE', 'Web Crypto is unavailable in this extension context.');
  return globalThis.crypto;
}

function plaintextBytes(value: ArrayBuffer | Uint8Array): Uint8Array {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  if (bytes.byteLength > 50 * 1024 * 1024) throw cryptoError('ENCRYPTION_FAILED', 'Encrypted input exceeds the existing aggregate transfer limit.');
  return bytes;
}

export class EncryptionService {
  constructor(readonly keyManager: KeyManager) {}

  async initialize(storageState: EncryptionStorageState) {
    return this.keyManager.initialize(storageState);
  }

  async encryptBytes(value: ArrayBuffer | Uint8Array, context: EncryptionRecordContext): Promise<EncryptedEnvelopeV2> {
    const keyRecord = await this.keyManager.activeRecord();
    await this.keyManager.reserveEncryption(keyRecord.keyId);
    const iv = cryptoApi().getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
    const aad = canonicalAadBytes(contextForKey(context, keyRecord.keyId));
    let ciphertextAndTag: ArrayBuffer;
    try {
      ciphertextAndTag = await cryptoApi().subtle.encrypt({ name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: aad as unknown as BufferSource, tagLength: AES_GCM_TAG_BITS }, keyRecord.cryptoKey, plaintextBytes(value) as unknown as BufferSource);
    } catch (error) {
      throw cryptoError('ENCRYPTION_FAILED', 'Encrypted record creation failed.', error);
    }
    return createEnvelope({ keyId: keyRecord.keyId, iv, ciphertextAndTag, generation: context.generation });
  }

  async decryptBytes(envelope: EncryptedEnvelopeV2, context: EncryptionRecordContext): Promise<ArrayBuffer> {
    validateEnvelope(envelope);
    const keyRecord = await this.keyManager.record(envelope.keyId);
    const aad = canonicalAadBytes(contextForKey(context, envelope.keyId));
    const { iv, ciphertextAndTag } = envelopeBytes(envelope);
    try {
      return await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: aad as unknown as BufferSource, tagLength: AES_GCM_TAG_BITS }, keyRecord.cryptoKey, ciphertextAndTag as unknown as BufferSource);
    } catch (error) {
      throw cryptoError('AUTHENTICATION_FAILED', 'Encrypted record authentication failed.', error);
    }
  }

  async encryptText(value: string, context: EncryptionRecordContext): Promise<EncryptedEnvelopeV2> {
    if (typeof value !== 'string') throw cryptoError('ENCRYPTION_FAILED', 'Encrypted text input is invalid.');
    return this.encryptBytes(new TextEncoder().encode(value), context);
  }

  async decryptText(envelope: EncryptedEnvelopeV2, context: EncryptionRecordContext): Promise<string> {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(await this.decryptBytes(envelope, context));
    } catch (error) {
      if (error instanceof Error && 'code' in error) throw error;
      throw cryptoError('DECRYPTION_FAILED', 'Encrypted text could not be decoded.', error);
    }
  }

  async encryptStructured(value: unknown, context: EncryptionRecordContext): Promise<EncryptedEnvelopeV2> {
    let serialized: string;
    try { serialized = JSON.stringify(value); } catch (error) { throw cryptoError('ENCRYPTION_FAILED', 'Structured encrypted payload is not serializable.', error); }
    if (serialized === undefined) throw cryptoError('ENCRYPTION_FAILED', 'Structured encrypted payload is not serializable.');
    return this.encryptText(serialized, context);
  }

  async decryptStructured<T>(envelope: EncryptedEnvelopeV2, context: EncryptionRecordContext): Promise<T> {
    const text = await this.decryptText(envelope, context);
    try { return JSON.parse(text) as T; } catch (error) { throw cryptoError('DECRYPTION_FAILED', 'Encrypted structured payload is invalid.', error); }
  }
}

export function createEncryptionService(): EncryptionService {
  return new EncryptionService(new KeyManager());
}
