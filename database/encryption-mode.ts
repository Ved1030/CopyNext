import { db } from './db';
import type { EncryptionActivationRecord } from './encrypted-types';

/**
 * The in-memory flag is only a fast path for the current extension context.
 * The durable activation record is authoritative across service-worker,
 * side-panel and popup contexts. A marker or encrypted data without a marker
 * never permits a plaintext fallback.
 */
let enabled = false;
let resolution: Promise<boolean> | null = null;

function activationError(message: string): Error {
  const error = new Error(message);
  error.name = 'EncryptedStorageRequiredError';
  return error;
}

export function isEncryptedStorageEnabled(): boolean { return enabled; }

export async function resolveEncryptedStorageMode(): Promise<boolean> {
  if (enabled) return true;
  if (resolution) return resolution;
  resolution = (async () => {
    const activation = await db.encryptionMeta.get('activation') as EncryptionActivationRecord | undefined;
    const [plainCollections, plainItems, plainAttachments, encryptedCollections, encryptedItems, encryptedAttachments, encryptedPending] = await Promise.all([
      db.collections.count(), db.items.count(), db.attachments.count(),
      db.encryptedCollections.count(), db.encryptedItems.count(), db.encryptedAttachments.count(), db.encryptedPending.count(),
    ]);
    const plaintextCount = plainCollections + plainItems + plainAttachments;
    const encryptedCount = encryptedCollections + encryptedItems + encryptedAttachments + encryptedPending;
    if (activation && (activation.formatVersion !== 2 || (activation.state !== 'migrating' && activation.state !== 'encrypted'))) throw activationError('Encrypted storage activation metadata is invalid. Refusing both plaintext and encrypted fallback.');
    if (activation?.state === 'migrating') throw activationError('Encrypted storage migration is in progress or requires recovery. Plaintext operations are blocked.');
    if (activation?.state === 'encrypted') {
      if (plaintextCount > 0) throw activationError('Encrypted storage is active but plaintext records remain. Refusing mixed-mode access.');
      enabled = true;
      return true;
    }
    if (encryptedCount > 0) throw activationError('Encrypted records exist without an activation marker. Refusing plaintext fallback.');
    // A marker-free database is allowed to remain a legacy plaintext install.
    void plainCollections; void plainItems; void plainAttachments;
    return false;
  })().finally(() => { resolution = null; });
  return resolution;
}

export function enableEncryptedStorageForIsolatedTest(): void { enabled = true; resolution = null; }
export function disableEncryptedStorageForIsolatedTest(): void { enabled = false; resolution = null; }
export function resetEncryptionModeForIsolatedTest(): void { enabled = false; resolution = null; }
export function assertEncryptedStorageEnabled(): void {
  if (!enabled) throw activationError('Encrypted storage is disabled outside the isolated development/test activation boundary.');
}
