import { browser } from 'wxt/browser';
import { db, clearPendingCapture, encryptedAddItemWithBlobs, encryptedCreateCollection, encryptedGetAttachment, encryptedListItems, encryptedListCollections, getPendingCapture, listCollections, migratePlaintextToEncrypted, resetEncryptedRepositoryForIsolatedTest, setPendingCapture } from '@/database';
import { disableEncryptedStorageForIsolatedTest, enableEncryptedStorageForIsolatedTest, resetEncryptionModeForIsolatedTest, resolveEncryptedStorageMode } from '@/database/encryption-mode';

export async function encryptedStorageTestHarness(command: string): Promise<unknown> {
  if (command === 'seed') {
    disableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    await db.transaction('rw', db.collections, db.items, db.attachments, async () => {
      await db.collections.clear(); await db.items.clear(); await db.attachments.clear();
      await db.collections.add({ id: 'test-col', name: 'Private collection', description: 'Synthetic only', createdAt: 1, updatedAt: 1 });
      await db.items.add({ id: 'test-item', collectionId: 'test-col', type: 'file', content: 'Synthetic secret text', sourceUrl: 'https://synthetic.invalid/source', sourceTitle: 'Synthetic title', position: 0, createdAt: 2, updatedAt: 2 });
      await db.attachments.add({ id: 'test-attachment', itemId: 'test-item', filename: 'synthetic.pdf', mimeType: 'application/pdf', size: 8, blob: new Blob([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55])], { type: 'application/pdf' }), createdAt: 2, checksum: 'synthetic-checksum' });
    });
    await db.transaction('rw', db.encryptedCollections, db.encryptedItems, db.encryptedAttachments, db.encryptionMeta, async () => { await db.encryptedCollections.clear(); await db.encryptedItems.clear(); await db.encryptedAttachments.clear(); await db.encryptionMeta.clear(); });
    return { seeded: true };
  }
  if (command === 'migrate') {
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    return migratePlaintextToEncrypted({ batchSize: 1 });
  }
  if (command === 'interrupt-and-resume') {
    disableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    await encryptedStorageTestHarness('seed');
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    let interrupted = false; try { await migratePlaintextToEncrypted({ batchSize: 1, failAfter: 1 }); } catch { interrupted = true; }
    const afterFailure = { plaintext: await db.collections.count() + await db.items.count() + await db.attachments.count(), encrypted: await db.encryptedCollections.count() + await db.encryptedItems.count() + await db.encryptedAttachments.count(), migration: await db.encryptionMeta.get('migration') };
    const resumed = await migratePlaintextToEncrypted({ batchSize: 1 });
    return { interrupted, afterFailure, resumed, plaintextAfterResume: await db.collections.count() + await db.items.count() + await db.attachments.count() };
  }
  if (command === 'write-read') {
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const collection = await encryptedCreateCollection('Created encrypted');
    const item = await encryptedAddItemWithBlobs(collection.id, { type: 'file', content: 'Encrypted new content', sourceUrl: 'https://synthetic.invalid/new' }, [{ filename: 'new.bin', mimeType: 'application/octet-stream', blob: new Blob([new Uint8Array([1, 2, 3, 4, 5])]) }]);
    const attachment = (await encryptedListItems(collection.id))[0]?.attachments[0];
    const full = attachment ? await encryptedGetAttachment(attachment.id) : undefined;
    return { collection, item, attachment: full ? { filename: full.filename, mimeType: full.mimeType, bytes: Array.from(new Uint8Array(await full.blob.arrayBuffer())) } : null, collections: await encryptedListCollections(), plaintext: await db.collections.count() + await db.items.count() + await db.attachments.count() };
  }
  if (command === 'snapshot') {
    return {
      plaintext: await db.collections.count() + await db.items.count() + await db.attachments.count(),
      encrypted: await db.encryptedCollections.count() + await db.encryptedItems.count() + await db.encryptedAttachments.count(),
      collectionKeys: Object.keys((await db.encryptedCollections.toCollection().first()) || {}),
      itemKeys: Object.keys((await db.encryptedItems.toCollection().first()) || {}),
      attachmentKeys: Object.keys((await db.encryptedAttachments.toCollection().first()) || {}),
      activation: await db.encryptionMeta.get('activation'),
    };
  }
  if (command === 'durable-activation') {
    resetEncryptionModeForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const collections = await listCollections();
    return { encryptedMode: await resolveEncryptedStorageMode(), collectionCount: collections.length, activation: await db.encryptionMeta.get('activation') };
  }
  if (command === 'transaction-failure') {
    await encryptedStorageTestHarness('seed');
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const failureHook = () => { throw new Error('Synthetic transaction failure.'); };
    db.encryptedItems.hook('creating').subscribe(failureHook as never);
    let failed = false;
    try { await migratePlaintextToEncrypted({ batchSize: 1 }); } catch { failed = true; }
    db.encryptedItems.hook('creating').unsubscribe(failureHook as never);
    return { failed, plaintext: await db.collections.count() + await db.items.count() + await db.attachments.count(), encrypted: await db.encryptedCollections.count() + await db.encryptedItems.count() + await db.encryptedAttachments.count(), activation: await db.encryptionMeta.get('activation') };
  }
  if (command === 'quota-failure') {
    await encryptedStorageTestHarness('seed');
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const failureHook = () => { throw new DOMException('Synthetic quota exhaustion.', 'QuotaExceededError'); };
    db.encryptedItems.hook('creating').subscribe(failureHook as never);
    let failed = false;
    try { await migratePlaintextToEncrypted({ batchSize: 1 }); } catch { failed = true; }
    db.encryptedItems.hook('creating').unsubscribe(failureHook as never);
    return { failed, plaintext: await db.collections.count() + await db.items.count() + await db.attachments.count(), encrypted: await db.encryptedCollections.count() + await db.encryptedItems.count() + await db.encryptedAttachments.count(), activation: await db.encryptionMeta.get('activation') };
  }
  if (command === 'lease-and-concurrency') {
    await encryptedStorageTestHarness('seed');
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    await encryptedCreateCollection('Synthetic key bootstrap');
    await db.encryptedCollections.clear();
    await db.encryptionMeta.put({ id: 'migration', state: 'running', owner: 'expired-owner', leaseUntil: Date.now() - 1, collectionsDone: 0, itemsDone: 0, attachmentsDone: 0, updatedAt: Date.now() });
    await db.encryptionMeta.put({ id: 'activation', state: 'migrating', formatVersion: 2, owner: 'expired-owner', leaseUntil: Date.now() - 1, activatedAt: Date.now(), updatedAt: Date.now() });
    resetEncryptedRepositoryForIsolatedTest();
    const expiredLease = await migratePlaintextToEncrypted({ batchSize: 1 });
    await encryptedStorageTestHarness('seed');
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const concurrent = await Promise.allSettled([migratePlaintextToEncrypted({ batchSize: 1 }), migratePlaintextToEncrypted({ batchSize: 1 })]);
    return { expiredLease: expiredLease.state, concurrent: concurrent.map((result) => result.status), plaintext: await db.collections.count() + await db.items.count() + await db.attachments.count(), encrypted: await db.encryptedCollections.count() + await db.encryptedItems.count() + await db.encryptedAttachments.count() };
  }
  if (command === 'blocked-during-migration') {
    await encryptedStorageTestHarness('seed');
    await db.encryptionMeta.put({ id: 'activation', state: 'migrating', formatVersion: 2, owner: 'synthetic-owner', leaseUntil: Date.now() + 30_000, activatedAt: Date.now(), updatedAt: Date.now() });
    resetEncryptionModeForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    let blocked = false;
    try { await listCollections(); } catch { blocked = true; }
    return { blocked };
  }
  if (command === 'tamper') {
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const record = await db.encryptedItems.toCollection().first();
    if (!record) throw new Error('No encrypted item available for tamper test.');
    const bytes = new Uint8Array(record.payload.ciphertextAndTag.slice(0)); bytes[0] = (bytes[0] ?? 0) ^ 1;
    await db.encryptedItems.put({ ...record, payload: { ...record.payload, ciphertextAndTag: bytes.buffer } });
    try { await encryptedListItems(record.collectionId); return { rejected: false }; } catch (error) { return { rejected: true, code: (error as { code?: string }).code || 'unknown' }; }
  }
  if (command === 'missing-key') {
    const active = await new (await import('@/services/crypto')).IndexedDbKeyVault().getActive();
    if (!active) throw new Error('No active key available for missing-key test.');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('copynext-keyring', 1);
      request.onsuccess = () => { const database = request.result; const transaction = database.transaction('keys', 'readwrite'); transaction.objectStore('keys').delete(active.keyId); transaction.oncomplete = () => { database.close(); resolve(); }; transaction.onerror = () => reject(transaction.error); };
      request.onerror = () => reject(request.error);
    });
    resetEncryptedRepositoryForIsolatedTest();
    try { await encryptedListCollections(); return { rejected: false }; } catch (error) { return { rejected: true, code: (error as { code?: string }).code || 'unknown' }; }
  }
  if (command === 'pending') {
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    await setPendingCapture({ type: 'text', content: 'Synthetic pending capture', sourceUrl: 'https://synthetic.invalid/pending' });
    const stored = await db.encryptedPending.get('pending');
    const restored = await getPendingCapture();
    await clearPendingCapture();
    return { restored, fields: Object.keys(stored || {}), plaintextKeyAbsent: !(await db.encryptedPending.get('pending')) };
  }
  if (command === 'legacy-pending') {
    disableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const legacy = { type: 'text' as const, content: 'Synthetic legacy pending', sourceUrl: 'https://synthetic.invalid/legacy-pending' };
    await browser.storage.local.set({ cliprelay_pending_capture: legacy });
    enableEncryptedStorageForIsolatedTest(); resetEncryptedRepositoryForIsolatedTest();
    const restored = await getPendingCapture();
    return { restored, legacyRemoved: !(await browser.storage.local.get('cliprelay_pending_capture')).cliprelay_pending_capture, encryptedPresent: !!(await db.encryptedPending.get('pending')) };
  }
  throw new Error('Unknown encrypted storage test command.');
}
