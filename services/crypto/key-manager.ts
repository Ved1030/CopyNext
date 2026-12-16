import { cryptoError, CryptoFoundationError } from './crypto-errors';
import { IndexedDbKeyVault } from './key-vault';
import type { KeyVault } from './key-vault';
import type { EncryptionStorageState, KeyVaultRecord } from './crypto-types';
import { AES_GCM_KEY_BITS, DEFAULT_KEY_ENCRYPTION_LIMIT, ENCRYPTED_ALGORITHM } from './crypto-types';

function cryptoApi(): Crypto {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues) throw cryptoError('CRYPTO_UNAVAILABLE', 'Web Crypto is unavailable in this extension context.');
  return globalThis.crypto;
}

function newKeyId(): string {
  const bytes = cryptoApi().getRandomValues(new Uint8Array(16));
  return `key_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function validateCryptoKey(key: CryptoKey): void {
  const algorithm = key?.algorithm as AesKeyGenParams | undefined;
  const usages = [...(key?.usages ?? [])].sort().join(',');
  if (!key || key.type !== 'secret' || key.extractable !== false || algorithm?.name !== 'AES-GCM' || algorithm.length !== AES_GCM_KEY_BITS || usages !== 'decrypt,encrypt') {
    throw cryptoError('KEY_INVALID', 'Encrypted key properties are invalid.');
  }
}

export class KeyManager {
  private readonly vault: KeyVault;
  private readonly encryptionLimit: number;
  private initialization: Promise<KeyVaultRecord> | null = null;

  constructor(options: { vault?: KeyVault; encryptionLimit?: number } = {}) {
    this.vault = options.vault ?? new IndexedDbKeyVault();
    this.encryptionLimit = options.encryptionLimit ?? DEFAULT_KEY_ENCRYPTION_LIMIT;
    if (!Number.isSafeInteger(this.encryptionLimit) || this.encryptionLimit <= 0) throw cryptoError('KEY_INITIALIZATION_FAILED', 'Encrypted key usage limit is invalid.');
  }

  async initialize(storageState: EncryptionStorageState): Promise<KeyVaultRecord> {
    if (this.initialization) return this.initialization;
    this.initialization = this.initializeOnce(storageState).catch((error) => {
      this.initialization = null;
      throw error;
    });
    return this.initialization;
  }

  private async initializeOnce(storageState: EncryptionStorageState): Promise<KeyVaultRecord> {
    const existing = await this.vault.getActive();
    if (existing) {
      validateVaultRecord(existing);
      return existing;
    }
    if (!['fresh', 'legacy-plaintext'].includes(storageState)) {
      if (storageState === 'encrypted' || storageState === 'mixed') throw cryptoError('KEY_MISSING', 'Encrypted records exist but their key is unavailable.');
      throw cryptoError('KEY_INITIALIZATION_FAILED', 'Encrypted storage state is unknown; refusing to create a replacement key.');
    }
    const key = await cryptoApi().subtle.generateKey({ name: 'AES-GCM', length: AES_GCM_KEY_BITS }, false, ['encrypt', 'decrypt']);
    validateCryptoKey(key as CryptoKey);
    const candidate: KeyVaultRecord = {
      keyId: newKeyId(),
      cryptoKey: key as CryptoKey,
      formatVersion: 1,
      algorithm: ENCRYPTED_ALGORITHM,
      usages: ['encrypt', 'decrypt'],
      extractable: false,
      status: 'active',
      createdAt: Date.now(),
      encryptionCount: 0,
      encryptionLimit: this.encryptionLimit,
    };
    const committed = await this.vault.createOrGetActive(candidate);
    validateVaultRecord(committed);
    return committed;
  }

  async activeRecord(): Promise<KeyVaultRecord> {
    const record = await this.vault.getActive();
    if (!record) throw cryptoError('KEY_MISSING', 'Encrypted key is missing.');
    validateVaultRecord(record);
    return record;
  }

  async record(keyId: string): Promise<KeyVaultRecord> {
    const record = await this.vault.get(keyId);
    if (!record) throw cryptoError('KEY_MISSING', 'The key required by this encrypted record is missing.');
    validateVaultRecord(record);
    return record;
  }

  async reserveEncryption(keyId: string): Promise<number> {
    return this.vault.reserveEncryption(keyId);
  }

  get keyVault(): KeyVault { return this.vault; }
}

export function validateVaultRecord(record: KeyVaultRecord): void {
  if (!record || record.formatVersion !== 1 || record.algorithm !== ENCRYPTED_ALGORITHM || record.status !== 'active' || record.extractable !== false || !Array.isArray(record.usages) || record.usages.length !== 2 || record.usages[0] !== 'encrypt' || record.usages[1] !== 'decrypt' || !Number.isSafeInteger(record.encryptionCount) || !Number.isSafeInteger(record.encryptionLimit) || record.encryptionCount < 0 || record.encryptionLimit <= 0) {
    throw cryptoError('KEY_INVALID', 'Encrypted key record metadata is invalid.');
  }
  validateCryptoKey(record.cryptoKey);
}
