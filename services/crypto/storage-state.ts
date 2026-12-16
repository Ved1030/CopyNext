import type { EncryptionStorageState } from './crypto-types';

export type StorageRecordRepresentation = 'plaintext' | 'encrypted' | 'unknown';

export interface StorageRecordDescriptor {
  representation: StorageRecordRepresentation;
}

export interface StorageStateSnapshot {
  primaryDatabasePresent: boolean;
  records: readonly StorageRecordDescriptor[];
  pendingCapture?: StorageRecordDescriptor;
  migration: 'none' | 'active' | 'unknown';
  keyVault: { activeKeyCount: number; readable: boolean };
}

export interface StorageStateInspection {
  state: EncryptionStorageState;
  evidence: readonly string[];
}

/**
 * Pure, conservative boundary for Phase 3 repository integration. The caller
 * must derive this snapshot from actual database rows, migration metadata and
 * key-vault inspection; a user-controlled state label is not accepted.
 */
export function inspectStorageState(snapshot: StorageStateSnapshot): StorageStateInspection {
  const evidence: string[] = [];
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.keyVault || !Number.isSafeInteger(snapshot.keyVault.activeKeyCount) || snapshot.keyVault.activeKeyCount < 0 || snapshot.keyVault.activeKeyCount > 1 || typeof snapshot.keyVault.readable !== 'boolean') {
    return { state: 'unknown', evidence: ['key-vault snapshot is invalid'] };
  }
  if (!['none', 'active', 'unknown'].includes(snapshot.migration)) return { state: 'unknown', evidence: ['migration snapshot is invalid'] };
  if (!Array.isArray(snapshot.records) || snapshot.records.some((record) => !record || !['plaintext', 'encrypted', 'unknown'].includes(record.representation))) return { state: 'unknown', evidence: ['record representation is invalid'] };
  if (snapshot.pendingCapture && !['plaintext', 'encrypted', 'unknown'].includes(snapshot.pendingCapture.representation)) return { state: 'unknown', evidence: ['pending capture representation is invalid'] };
  if (snapshot.migration === 'unknown' || !snapshot.keyVault.readable) return { state: 'unknown', evidence: ['migration or key-vault state is unreadable'] };
  if (snapshot.keyVault.activeKeyCount > 1) return { state: 'unknown', evidence: ['multiple active key records exist'] };

  const representations = [...snapshot.records.map((record) => record.representation), ...(snapshot.pendingCapture ? [snapshot.pendingCapture.representation] : [])];
  if (representations.includes('unknown')) return { state: 'unknown', evidence: ['an actual record format is unknown'] };
  const hasPlaintext = representations.includes('plaintext');
  const hasEncrypted = representations.includes('encrypted');
  if (!snapshot.primaryDatabasePresent && representations.length > 0) return { state: 'unknown', evidence: ['records exist without a readable primary database'] };
  if (snapshot.migration === 'active') return { state: 'mixed', evidence: ['migration metadata is active; first-key creation is not permitted from this snapshot'] };
  if (!hasPlaintext && !hasEncrypted) return { state: 'fresh', evidence: ['no persistent content records are present'] };
  if (hasPlaintext && hasEncrypted) return { state: 'mixed', evidence: ['plaintext and encrypted records coexist'] };
  if (hasEncrypted) return { state: 'encrypted', evidence: ['all inspected records use the encrypted representation'] };
  return { state: 'legacy-plaintext', evidence: ['all inspected records use the verified legacy plaintext representation'] };
}
