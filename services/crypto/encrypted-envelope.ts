import { cryptoError } from './crypto-errors';
import type { EncryptedEnvelopeV2 } from './crypto-types';
import {
  AES_GCM_IV_BYTES,
  AES_GCM_TAG_BYTES,
  ENCRYPTED_ALGORITHM,
  ENCRYPTED_AAD_VERSION,
  ENCRYPTED_ENVELOPE_FORMAT,
  MAX_ENVELOPE_CIPHERTEXT_BYTES,
} from './crypto-types';

const ENVELOPE_KEYS = ['aadVersion', 'algorithm', 'ciphertextAndTag', 'ciphertextByteLength', 'format', 'generation', 'iv', 'keyId'] as const;

function exactArrayBuffer(value: ArrayBuffer | Uint8Array, label: string): ArrayBuffer {
  if (value instanceof ArrayBuffer) return value;
  if (!(value instanceof Uint8Array)) throw cryptoError('ENVELOPE_INVALID', `Invalid encrypted ${label}.`);
  if (value.byteOffset === 0 && value.byteLength === value.buffer.byteLength && value.buffer instanceof ArrayBuffer) return value.buffer;
  return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;
}

export function createEnvelope(args: {
  keyId: string;
  iv: ArrayBuffer | Uint8Array;
  ciphertextAndTag: ArrayBuffer;
  generation: number;
}): EncryptedEnvelopeV2 {
  const iv = exactArrayBuffer(args.iv, 'initialization vector');
  const envelope: EncryptedEnvelopeV2 = {
    format: ENCRYPTED_ENVELOPE_FORMAT,
    algorithm: ENCRYPTED_ALGORITHM,
    keyId: args.keyId,
    iv,
    aadVersion: ENCRYPTED_AAD_VERSION,
    ciphertextAndTag: args.ciphertextAndTag,
    ciphertextByteLength: args.ciphertextAndTag.byteLength,
    generation: args.generation,
  };
  validateEnvelope(envelope);
  return envelope;
}

export function validateEnvelope(value: unknown): asserts value is EncryptedEnvelopeV2 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw cryptoError('ENVELOPE_INVALID', 'Encrypted record envelope is not an object.');
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const expectedKeys = [...ENVELOPE_KEYS].sort();
  if (keys.length !== expectedKeys.length || keys.some((key, index) => key !== expectedKeys[index])) {
    throw cryptoError('ENVELOPE_INVALID', 'Encrypted record envelope has an invalid shape.');
  }
  if (record.format !== ENCRYPTED_ENVELOPE_FORMAT || record.algorithm !== ENCRYPTED_ALGORITHM || record.aadVersion !== ENCRYPTED_AAD_VERSION) {
    throw cryptoError('UNSUPPORTED_FORMAT', 'Encrypted record format or algorithm is unsupported.');
  }
  if (typeof record.keyId !== 'string' || record.keyId.length === 0 || record.keyId.length > 128 || !/^[A-Za-z0-9._-]+$/.test(record.keyId)) {
    throw cryptoError('ENVELOPE_INVALID', 'Encrypted record key identifier is invalid.');
  }
  if (!(record.iv instanceof ArrayBuffer) || record.iv.byteLength !== AES_GCM_IV_BYTES) {
    throw cryptoError('ENVELOPE_INVALID', 'Encrypted record initialization vector is invalid.');
  }
  if (!(record.ciphertextAndTag instanceof ArrayBuffer)) throw cryptoError('ENVELOPE_INVALID', 'Encrypted record ciphertext is invalid.');
  if (record.ciphertextAndTag.byteLength > MAX_ENVELOPE_CIPHERTEXT_BYTES) throw cryptoError('ENVELOPE_INVALID', 'Encrypted ciphertext is too large.');
  if (record.ciphertextAndTag.byteLength < AES_GCM_TAG_BYTES) throw cryptoError('ENVELOPE_INVALID', 'Encrypted record authentication tag is truncated.');
  if (!Number.isSafeInteger(record.ciphertextByteLength) || record.ciphertextByteLength !== record.ciphertextAndTag.byteLength) {
    throw cryptoError('ENVELOPE_INVALID', 'Encrypted record size declaration is inconsistent.');
  }
  if (!Number.isSafeInteger(record.generation) || (record.generation as number) < 0) throw cryptoError('ENVELOPE_INVALID', 'Encrypted record generation is invalid.');
}

export function envelopeBytes(envelope: EncryptedEnvelopeV2): { iv: Uint8Array; ciphertextAndTag: Uint8Array } {
  validateEnvelope(envelope);
  return {
    iv: new Uint8Array(envelope.iv),
    ciphertextAndTag: new Uint8Array(envelope.ciphertextAndTag),
  };
}
