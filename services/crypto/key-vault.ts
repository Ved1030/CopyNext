import { cryptoError, CryptoFoundationError } from './crypto-errors';
import type { KeyVaultRecord } from './crypto-types';

export interface KeyVault {
  getActive(): Promise<KeyVaultRecord | null>;
  get(keyId: string): Promise<KeyVaultRecord | null>;
  createOrGetActive(candidate: KeyVaultRecord): Promise<KeyVaultRecord>;
  reserveEncryption(keyId: string): Promise<number>;
}

function storageError(cause?: unknown): CryptoFoundationError {
  return cryptoError('STORAGE_FAILURE', 'Encrypted key storage is unavailable.', cause);
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(storageError(request.error));
  });
}

function validateVaultRecordShape(record: KeyVaultRecord): KeyVaultRecord {
  if (!record || typeof record !== 'object' || typeof record.keyId !== 'string' || !record.cryptoKey) throw cryptoError('KEY_INVALID', 'Encrypted key record is malformed.');
  return record;
}

export class IndexedDbKeyVault implements KeyVault {
  static readonly databaseName = 'copynext-keyring';
  private databasePromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (this.databasePromise) return this.databasePromise;
    if (typeof indexedDB === 'undefined') return Promise.reject(cryptoError('CRYPTO_UNAVAILABLE', 'IndexedDB is unavailable for encrypted key storage.'));
    this.databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(IndexedDbKeyVault.databaseName, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('keys')) {
          const store = database.createObjectStore('keys', { keyPath: 'keyId' });
          store.createIndex('status', 'status', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(storageError(request.error));
      request.onblocked = () => reject(storageError());
    });
    return this.databasePromise;
  }

  async getActive(): Promise<KeyVaultRecord | null> {
    const database = await this.open();
    const transaction = database.transaction('keys', 'readonly');
    const records = await requestResult(transaction.objectStore('keys').index('status').getAll('active')) as KeyVaultRecord[];
    if (records.length > 1) throw cryptoError('KEY_INVALID', 'Multiple active encrypted keys were found.');
    return records[0] ? validateVaultRecordShape(records[0]) : null;
  }

  async get(keyId: string): Promise<KeyVaultRecord | null> {
    const database = await this.open();
    const transaction = database.transaction('keys', 'readonly');
    const record = await requestResult(transaction.objectStore('keys').get(keyId)) as KeyVaultRecord | undefined;
    return record ? validateVaultRecordShape(record) : null;
  }

  async createOrGetActive(candidate: KeyVaultRecord): Promise<KeyVaultRecord> {
    const database = await this.open();
    const transaction = database.transaction('keys', 'readwrite');
    const store = transaction.objectStore('keys');
    let result: KeyVaultRecord;
    const activeRequest = store.index('status').getAll('active');
    activeRequest.onsuccess = () => {
      const activeRecords = activeRequest.result as KeyVaultRecord[];
      if (activeRecords.length > 1) {
        transaction.abort();
        return;
      }
      const existing = activeRecords[0];
      if (existing) {
        result = validateVaultRecordShape(existing);
        return;
      }
      store.add(candidate);
      result = candidate;
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(storageError(transaction.error));
      transaction.onabort = () => reject(storageError(transaction.error));
    });
    return result!;
  }

  async reserveEncryption(keyId: string): Promise<number> {
    const database = await this.open();
    const transaction = database.transaction('keys', 'readwrite');
    const store = transaction.objectStore('keys');
    let nextCount = 0;
    let failure: CryptoFoundationError | null = null;
    const request = store.get(keyId);
    request.onsuccess = () => {
      const record = request.result as KeyVaultRecord | undefined;
      if (!record) { failure = cryptoError('KEY_MISSING', 'Encrypted key is missing.'); transaction.abort(); return; }
      if (!Number.isSafeInteger(record.encryptionCount) || !Number.isSafeInteger(record.encryptionLimit) || record.encryptionCount < 0 || record.encryptionLimit <= 0) { failure = cryptoError('KEY_INVALID', 'Encrypted key usage metadata is malformed.'); transaction.abort(); return; }
      if (record.encryptionCount >= record.encryptionLimit) { failure = cryptoError('KEY_USAGE_LIMIT_REACHED', 'Encrypted key usage limit reached.'); transaction.abort(); return; }
      nextCount = record.encryptionCount + 1;
      store.put({ ...record, encryptionCount: nextCount });
    };
    try {
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(storageError(transaction.error));
        transaction.onabort = () => reject(failure ?? storageError(transaction.error));
      });
    } catch (error) {
      if (error instanceof CryptoFoundationError && error.code === 'KEY_USAGE_LIMIT_REACHED') throw error;
      throw error;
    }
    return nextCount;
  }
}

/** In-memory vault used only by unit tests; production uses IndexedDbKeyVault. */
export class InMemoryKeyVault implements KeyVault {
  private readonly records = new Map<string, KeyVaultRecord>();

  async getActive(): Promise<KeyVaultRecord | null> {
    const active = [...this.records.values()].filter((record) => record.status === 'active');
    if (active.length > 1) throw cryptoError('KEY_INVALID', 'Multiple active encrypted keys were found.');
    return active[0] ?? null;
  }

  async get(keyId: string): Promise<KeyVaultRecord | null> { return this.records.get(keyId) ?? null; }

  async createOrGetActive(candidate: KeyVaultRecord): Promise<KeyVaultRecord> {
    const existing = await this.getActive();
    if (existing) return existing;
    this.records.set(candidate.keyId, candidate);
    return candidate;
  }

  async reserveEncryption(keyId: string): Promise<number> {
    const record = this.records.get(keyId);
    if (!record) throw cryptoError('KEY_MISSING', 'Encrypted key is missing.');
    if (record.encryptionCount >= record.encryptionLimit) throw cryptoError('KEY_USAGE_LIMIT_REACHED', 'Encrypted key usage limit reached.');
    record.encryptionCount += 1;
    return record.encryptionCount;
  }

  remove(keyId: string) { this.records.delete(keyId); }
  count() { return this.records.size; }
}
