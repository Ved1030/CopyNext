import { describe, expect, it } from 'vitest';
import {
  AES_GCM_TAG_BYTES,
  EncryptionService,
  InMemoryKeyVault,
  KeyManager,
  canonicalAadString,
  validateEnvelope,
  inspectStorageState,
  type KeyVaultRecord,
} from '@/services/crypto';

const context = {
  recordType: 'item' as const,
  recordId: 'item-1',
  field: 'content',
  collectionId: 'col-1',
  generation: 0,
};

async function readyService(options: { limit?: number } = {}) {
  const vault = new InMemoryKeyVault();
  const manager = new KeyManager({ vault, encryptionLimit: options.limit });
  await manager.initialize('legacy-plaintext');
  return { vault, manager, service: new EncryptionService(manager) };
}

describe('canonical encrypted record context', () => {
  it('uses a fixed, unambiguous serialization', () => {
    expect(canonicalAadString({ ...context, keyId: 'key-test', format: 'cliprelay.enc.v2', aadVersion: 1 })).toBe('[[' +
      '"aadVersion",1],["format","cliprelay.enc.v2"],["recordType","item"],["recordId","item-1"],["field","content"],' +
      '["parentId",null],["collectionId","col-1"],["keyId","key-test"],["generation",0]]');
  });
  it('distinguishes empty fields and safely canonicalizes optional nullish fields', () => {
    const base = { ...context, keyId: 'key-test', format: 'cliprelay.enc.v2' as const, aadVersion: 1 as const };
    const withUnicode = canonicalAadString({ ...base, recordId: 'item|1/☃', field: 'payload[]' });
    const withEmptyCollection = () => canonicalAadString({ ...base, collectionId: '' });
    const omitted = canonicalAadString(base);
    expect(withUnicode).not.toBe(omitted);
    const expectContextError = (operation: () => unknown) => {
      try { operation(); throw new Error('Expected context validation to fail.'); }
      catch (error) { expect(error).toMatchObject({ code: 'RECORD_CONTEXT_MISMATCH' }); }
    };
    expectContextError(withEmptyCollection);
    expectContextError(() => canonicalAadString({ ...base, parentId: null as unknown as undefined }));
  });

  it('rejects oversized and invalid generations before Web Crypto', () => {
    const base = { ...context, keyId: 'key-test', format: 'cliprelay.enc.v2' as const, aadVersion: 1 as const };
    const expectContextError = (operation: () => unknown) => {
      try { operation(); throw new Error('Expected context validation to fail.'); }
      catch (error) { expect(error).toMatchObject({ code: 'RECORD_CONTEXT_MISMATCH' }); }
    };
    expectContextError(() => canonicalAadString({ ...base, recordId: 'x'.repeat(513) }));
    expectContextError(() => canonicalAadString({ ...base, generation: -1 }));
    expectContextError(() => canonicalAadString({ ...base, generation: Number.MAX_SAFE_INTEGER + 1 }));
  });
});

describe('AES-256-GCM foundation', () => {
  it('matches the NIST AES-256-GCM empty-payload known-answer vector', async () => {
    // NIST CAVP GCM test vectors:
    // https://csrc.nist.gov/Projects/cryptographic-algorithm-validation-program/cavp-testing-block-cipher-modes
    const keyBytes = new Uint8Array(32);
    const iv = new Uint8Array(12);
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, new Uint8Array()));
    expect(Array.from(ciphertext, (byte) => byte.toString(16).padStart(2, '0')).join('')).toBe('530f8afbc74536b9a963b4f1c4cb738b');
    expect(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext))).toHaveLength(0);
  });

  it('round-trips text, structured data and exact binary bytes', async () => {
    const { service } = await readyService();
    const textEnvelope = await service.encryptText('नमस्ते · ClipRelay', context);
    expect(await service.decryptText(textEnvelope, context)).toBe('नमस्ते · ClipRelay');

    const structuredEnvelope = await service.encryptStructured({ markdown: '# Heading', count: 3 }, { ...context, field: 'payload' });
    await expect(service.decryptStructured<{ markdown: string; count: number }>(structuredEnvelope, { ...context, field: 'payload' })).resolves.toEqual({ markdown: '# Heading', count: 3 });

    const original = crypto.getRandomValues(new Uint8Array(25 * 1024));
    const binaryEnvelope = await service.encryptBytes(original, { ...context, field: 'blob' });
    const restored = new Uint8Array(await service.decryptBytes(binaryEnvelope, { ...context, field: 'blob' }));
    expect(restored).toEqual(original);
    expect(binaryEnvelope.ciphertextAndTag.byteLength).toBe(binaryEnvelope.ciphertextByteLength);
    expect(binaryEnvelope.ciphertextByteLength).toBe(original.byteLength + AES_GCM_TAG_BYTES);

    const backing = new Uint8Array([0, 1, 2, 3, 4, 5, 6]);
    const offsetBytes = backing.subarray(2, 5);
    const offsetEnvelope = await service.encryptBytes(offsetBytes, { ...context, field: 'offset-bytes' });
    expect(new Uint8Array(await service.decryptBytes(offsetEnvelope, { ...context, field: 'offset-bytes' }))).toEqual(new Uint8Array([2, 3, 4]));
    const emptyEnvelope = await service.encryptBytes(new Uint8Array(), { ...context, field: 'empty' });
    expect(new Uint8Array(await service.decryptBytes(emptyEnvelope, { ...context, field: 'empty' }))).toHaveLength(0);
  });

  it('uses a fresh IV for every encryption operation', async () => {
    const { service } = await readyService();
    const a = await service.encryptText('same', context);
    const b = await service.encryptText('same', { ...context, generation: 1 });
    expect(a.iv).not.toBe(b.iv);
  });

  it('rejects ciphertext, IV, AAD, key and generation tampering', async () => {
    const { service } = await readyService();
    const envelope = await service.encryptText('secret', context);
    const bytes = new Uint8Array(envelope.ciphertextAndTag.slice(0));
    bytes[0] = (bytes[0] ?? 0) ^ 0x01;
    await expect(service.decryptText({ ...envelope, ciphertextAndTag: bytes.buffer }, context)).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' });

    const iv = new Uint8Array(envelope.iv.slice(0));
    iv[0] = (iv[0] ?? 0) ^ 0x01;
    await expect(service.decryptText({ ...envelope, iv: iv.buffer }, context)).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' });
    await expect(service.decryptText(envelope, { ...context, field: 'other-field' })).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' });
    await expect(service.decryptText(envelope, { ...context, generation: 1 })).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' });
    await expect(service.decryptText(envelope, { ...context, collectionId: 'other-collection' })).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' });

    const wrongVault = new InMemoryKeyVault();
    const wrongManager = new KeyManager({ vault: wrongVault });
    const wrongKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) as CryptoKey;
    const wrongRecord: KeyVaultRecord = {
      keyId: envelope.keyId,
      cryptoKey: wrongKey,
      formatVersion: 1,
      algorithm: 'AES-GCM-256',
      usages: ['encrypt', 'decrypt'],
      extractable: false,
      status: 'active',
      createdAt: Date.now(),
      encryptionCount: 0,
      encryptionLimit: 100,
    };
    await wrongVault.createOrGetActive(wrongRecord);
    const wrongService = new EncryptionService(wrongManager);
    await expect(wrongService.decryptText(envelope, context)).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' });
  });

  it('rejects malformed envelopes before decryption', async () => {
    const { service } = await readyService();
    const envelope = await service.encryptText('valid', context);
    const expectEnvelopeError = (value: unknown, code: string) => {
      try { validateEnvelope(value); throw new Error('Expected envelope validation to fail.'); }
      catch (error) { expect(error).toMatchObject({ code }); }
    };
    expectEnvelopeError({ ...envelope, algorithm: 'PLAINTEXT' }, 'UNSUPPORTED_FORMAT');
    expectEnvelopeError({ ...envelope, format: 'cliprelay.enc.v1' }, 'UNSUPPORTED_FORMAT');
    expectEnvelopeError({ ...envelope, iv: new ArrayBuffer(1) }, 'ENVELOPE_INVALID');
    expectEnvelopeError({ ...envelope, ciphertextByteLength: envelope.ciphertextByteLength + 1 }, 'ENVELOPE_INVALID');
    expectEnvelopeError({ ...envelope, ciphertextAndTag: new ArrayBuffer(0) }, 'ENVELOPE_INVALID');
    expectEnvelopeError({ ...envelope, ciphertextAndTag: new Uint8Array(16) }, 'ENVELOPE_INVALID');
    expectEnvelopeError({ ...envelope, plaintext: 'not permitted' }, 'ENVELOPE_INVALID');
  });

  it('reserves a durable per-key encryption budget and fails closed', async () => {
    const { service, manager } = await readyService({ limit: 2 });
    await service.encryptText('one', context);
    await service.encryptText('two', { ...context, generation: 1 });
    await expect(service.encryptText('three', { ...context, generation: 2 })).rejects.toMatchObject({ code: 'KEY_USAGE_LIMIT_REACHED' });
    expect((await manager.activeRecord()).encryptionCount).toBe(2);
  });

  it('does not exceed the key usage limit under concurrent reservations', async () => {
    const { service, manager } = await readyService({ limit: 2 });
    const results = await Promise.allSettled([0, 1, 2, 3].map((index) => service.encryptText(`concurrent-${index}`, { ...context, generation: index })));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2);
    expect(results.filter((result) => result.status === 'rejected').every((result) => (result as PromiseRejectedResult).reason.code === 'KEY_USAGE_LIMIT_REACHED')).toBe(true);
    expect((await manager.activeRecord()).encryptionCount).toBe(2);
  });
});

describe('key initialization', () => {

  it('allows first-key creation for fresh and verified legacy plaintext states', async () => {
    const legacy = new KeyManager({ vault: new InMemoryKeyVault() });
    const record = await legacy.initialize('legacy-plaintext');
    expect(record.cryptoKey.extractable).toBe(false);
    expect(record.cryptoKey.usages).toEqual(['encrypt', 'decrypt']);
    await expect(crypto.subtle.exportKey('raw', record.cryptoKey)).rejects.toBeTruthy();
    await expect(crypto.subtle.exportKey('jwk', record.cryptoKey)).rejects.toBeTruthy();

    const fresh = new KeyManager({ vault: new InMemoryKeyVault() });
    await expect(fresh.initialize('fresh')).resolves.toBeTruthy();
  });

  it('fails closed for unknown or encrypted storage without a key', async () => {
    await expect(new KeyManager({ vault: new InMemoryKeyVault() }).initialize('encrypted')).rejects.toMatchObject({ code: 'KEY_MISSING' });
    await expect(new KeyManager({ vault: new InMemoryKeyVault() }).initialize('mixed')).rejects.toMatchObject({ code: 'KEY_MISSING' });
    await expect(new KeyManager({ vault: new InMemoryKeyVault() }).initialize('unknown')).rejects.toMatchObject({ code: 'KEY_INITIALIZATION_FAILED' });
  });

  it('uses one authoritative key under concurrent initialization', async () => {
    const vault = new InMemoryKeyVault();
    const managers = Array.from({ length: 12 }, () => new KeyManager({ vault }));
    const records = await Promise.all(managers.map((manager) => manager.initialize('fresh')));
    expect(new Set(records.map((record) => record.keyId)).size).toBe(1);
    expect(vault.count()).toBe(1);
  });

  it('does not replace a missing key for encrypted records', async () => {
    const vault = new InMemoryKeyVault();
    const manager = new KeyManager({ vault });
    const record = await manager.initialize('fresh');
    vault.remove(record.keyId);
    const restarted = new KeyManager({ vault });
    await expect(restarted.initialize('encrypted')).rejects.toMatchObject({ code: 'KEY_MISSING' });
    expect(vault.count()).toBe(0);
  });

  it('fails closed for malformed persisted key metadata', async () => {
    const vault = new InMemoryKeyVault();
    const manager = new KeyManager({ vault });
    const record = await manager.initialize('fresh');
    record.encryptionCount = -1;
    const restarted = new KeyManager({ vault });
    await expect(restarted.initialize('encrypted')).rejects.toMatchObject({ code: 'KEY_INVALID' });
  });
});

describe('trusted storage-state inspection boundary', () => {
  const base = { primaryDatabasePresent: true, records: [], migration: 'none' as const, keyVault: { activeKeyCount: 0, readable: true } };

  it('distinguishes fresh, verified legacy, encrypted and mixed snapshots', () => {
    expect(inspectStorageState(base).state).toBe('fresh');
    expect(inspectStorageState({ ...base, records: [{ representation: 'plaintext' }] }).state).toBe('legacy-plaintext');
    expect(inspectStorageState({ ...base, records: [{ representation: 'encrypted' }], keyVault: { activeKeyCount: 1, readable: true } }).state).toBe('encrypted');
    expect(inspectStorageState({ ...base, records: [{ representation: 'plaintext' }, { representation: 'encrypted' }], keyVault: { activeKeyCount: 1, readable: true } }).state).toBe('mixed');
  });

  it('fails closed for unknown records, active migration, malformed vault state and inconsistent databases', () => {
    expect(inspectStorageState({ ...base, records: [{ representation: 'unknown' }] }).state).toBe('unknown');
    expect(inspectStorageState({ ...base, migration: 'active' }).state).toBe('mixed');
    expect(inspectStorageState({ ...base, keyVault: { activeKeyCount: 2, readable: true } }).state).toBe('unknown');
    expect(inspectStorageState({ ...base, primaryDatabasePresent: false, records: [{ representation: 'plaintext' }] }).state).toBe('unknown');
    expect(inspectStorageState({ ...base, keyVault: { activeKeyCount: 0, readable: false } }).state).toBe('unknown');
  });

  it('includes pending capture state in the decision', () => {
    expect(inspectStorageState({ ...base, pendingCapture: { representation: 'plaintext' } }).state).toBe('legacy-plaintext');
    expect(inspectStorageState({ ...base, pendingCapture: { representation: 'encrypted' }, keyVault: { activeKeyCount: 1, readable: true } }).state).toBe('encrypted');
  });
});
