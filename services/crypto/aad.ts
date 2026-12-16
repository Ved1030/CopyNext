import { cryptoError } from './crypto-errors';
import type { CanonicalAadContext, EncryptionRecordContext } from './crypto-types';
import { ENCRYPTED_AAD_VERSION, ENCRYPTED_ENVELOPE_FORMAT } from './crypto-types';

const MAX_CONTEXT_STRING = 512;

function validateString(value: string, label: string) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_CONTEXT_STRING) {
    throw cryptoError('RECORD_CONTEXT_MISMATCH', `Invalid encrypted record ${label}.`);
  }
}

function validateContext(context: CanonicalAadContext) {
  if (!['collection', 'item', 'attachment'].includes(context.recordType)) {
    throw cryptoError('RECORD_CONTEXT_MISMATCH', 'Invalid encrypted record type.');
  }
  validateString(context.recordId, 'identifier');
  validateString(context.field, 'field.');
  validateString(context.keyId, 'key identifier.');
  if (context.parentId !== undefined) validateString(context.parentId, 'parent identifier.');
  if (context.collectionId !== undefined) validateString(context.collectionId, 'collection identifier.');
  if (!Number.isSafeInteger(context.generation) || context.generation < 0) {
    throw cryptoError('RECORD_CONTEXT_MISMATCH', 'Invalid encrypted record generation.');
  }
  if (context.format !== ENCRYPTED_ENVELOPE_FORMAT || context.aadVersion !== ENCRYPTED_AAD_VERSION) {
    throw cryptoError('UNSUPPORTED_FORMAT', 'Unsupported encrypted record context.');
  }
}

/**
 * Canonical AAD is an ordered JSON array, not a delimiter-joined string. JSON
 * escaping and explicit null values prevent ambiguity between missing fields,
 * Unicode values and values containing separators.
 */
export function canonicalAadString(context: CanonicalAadContext): string {
  validateContext(context);
  return JSON.stringify([
    ['aadVersion', context.aadVersion],
    ['format', context.format],
    ['recordType', context.recordType],
    ['recordId', context.recordId],
    ['field', context.field],
    ['parentId', context.parentId ?? null],
    ['collectionId', context.collectionId ?? null],
    ['keyId', context.keyId],
    ['generation', context.generation],
  ]);
}

export function canonicalAadBytes(context: CanonicalAadContext): Uint8Array {
  return new TextEncoder().encode(canonicalAadString(context));
}

export function contextForKey(context: EncryptionRecordContext, keyId: string): CanonicalAadContext {
  return {
    ...context,
    keyId,
    format: ENCRYPTED_ENVELOPE_FORMAT,
    aadVersion: ENCRYPTED_AAD_VERSION,
  };
}
