import { test, expect, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import path from 'node:path';

const PROBE_DATABASE = 'cliprelay-phase2-crypto-probe';

async function extensionWorker(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 30_000 });
}

async function probe(page: Page) {
  return page.evaluate(async (databaseName) => {
    const openDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('keys')) {
          const store = database.createObjectStore('keys', { keyPath: 'keyId' });
          store.createIndex('status', 'status', { unique: false });
          database.createObjectStore('records', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const database = await openDatabase();
    const initialize = async () => {
      const cryptoKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) as CryptoKey;
      const candidate = { keyId: `probe-${crypto.randomUUID()}`, cryptoKey, status: 'active' };
      const transaction = database.transaction('keys', 'readwrite');
      const store = transaction.objectStore('keys');
      return await new Promise<any>((resolve, reject) => {
        let record: any;
        const request = store.index('status').getAll('active');
        request.onsuccess = () => {
          const active = request.result as any[];
          record = active[0] ?? candidate;
          if (!active[0]) store.add(candidate);
        };
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => resolve(record);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    };
    const initialized = await Promise.all(Array.from({ length: 8 }, () => initialize()));
    const keyIds = [...new Set(initialized.map((record) => record.keyId))];
    const activeRecords = await new Promise<any[]>((resolve, reject) => {
      const transaction = database.transaction('keys', 'readonly');
      const request = transaction.objectStore('keys').index('status').getAll('active');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const active = activeRecords[0];
    const existing = await new Promise<any>((resolve, reject) => {
      const transaction = database.transaction('records', 'readonly');
      const textRequest = transaction.objectStore('records').get('record-1');
      const attachmentRequest = transaction.objectStore('records').get('record-attachment');
      transaction.oncomplete = () => resolve({ text: textRequest.result, attachment: attachmentRequest.result });
      transaction.onerror = () => reject(transaction.error);
    });
    if (!existing.text || !existing.attachment) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const aad = new TextEncoder().encode('cliprelay-phase2-probe|record-1');
      const plaintext = new TextEncoder().encode('synthetic ClipRelay foundation content');
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, active.cryptoKey, plaintext);
      const attachmentPlaintext = new Uint8Array(256 * 1024);
      for (let index = 0; index < attachmentPlaintext.length; index++) attachmentPlaintext[index] = index % 251;
      const attachmentIv = crypto.getRandomValues(new Uint8Array(12));
      const attachmentAad = new TextEncoder().encode('cliprelay-phase2-probe|record-attachment');
      const attachmentCiphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: attachmentIv, additionalData: attachmentAad, tagLength: 128 }, active.cryptoKey, attachmentPlaintext);
      const transaction = database.transaction('records', 'readwrite');
      transaction.objectStore('records').put({ id: 'record-1', format: 'cliprelay.enc.v2', keyId: active.keyId, iv: iv.buffer, aad: aad.buffer, ciphertextAndTag: ciphertext, ciphertextByteLength: ciphertext.byteLength, generation: 0 });
      transaction.objectStore('records').put({ id: 'record-attachment', format: 'cliprelay.enc.v2', keyId: active.keyId, iv: attachmentIv.buffer, aad: attachmentAad.buffer, ciphertextAndTag: attachmentCiphertext, ciphertextByteLength: attachmentCiphertext.byteLength, generation: 0, filename: 'synthetic.bin', mimeType: 'application/octet-stream' });
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    }
    const restored = await new Promise<any>((resolve, reject) => {
      const transaction = database.transaction(['keys', 'records'], 'readonly');
      const keyRequest = transaction.objectStore('keys').get(active.keyId);
      const recordRequest = transaction.objectStore('records').get('record-1');
      const attachmentRequest = transaction.objectStore('records').get('record-attachment');
      transaction.oncomplete = () => resolve({ key: keyRequest.result, record: recordRequest.result, attachment: attachmentRequest.result });
      transaction.onerror = () => reject(transaction.error);
    });
    const recovered = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: restored.record.iv, additionalData: restored.record.aad, tagLength: 128 }, restored.key.cryptoKey, restored.record.ciphertextAndTag);
    const attachmentRecovered = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: restored.attachment.iv, additionalData: restored.attachment.aad, tagLength: 128 }, restored.key.cryptoKey, restored.attachment.ciphertextAndTag));
    const attachmentExpected = new Uint8Array(256 * 1024);
    for (let index = 0; index < attachmentExpected.length; index++) attachmentExpected[index] = index % 251;
    const equal = (left: Uint8Array, right: Uint8Array) => left.length === right.length && left.every((value, index) => value === right[index]);
    const storedCiphertext = new Uint8Array((existing.text ?? restored.record).ciphertextAndTag ?? restored.record.ciphertextAndTag);
    const restoredCiphertext = new Uint8Array(restored.record.ciphertextAndTag);
    let tamperRejected = false;
    try { const tampered = restoredCiphertext.slice(); tampered[0] = (tampered[0] ?? 0) ^ 1; await crypto.subtle.decrypt({ name: 'AES-GCM', iv: restored.record.iv, additionalData: restored.record.aad, tagLength: 128 }, restored.key.cryptoKey, tampered); } catch { tamperRejected = true; }
    let wrongContextRejected = false;
    try { const wrongAad = new TextEncoder().encode('cliprelay-phase2-probe|wrong-context'); await crypto.subtle.decrypt({ name: 'AES-GCM', iv: restored.record.iv, additionalData: wrongAad, tagLength: 128 }, restored.key.cryptoKey, restored.record.ciphertextAndTag); } catch { wrongContextRejected = true; }
    let rawExportFailed = false;
    let jwkExportFailed = false;
    try { await crypto.subtle.exportKey('raw', restored.key.cryptoKey); } catch { rawExportFailed = true; }
    try { await crypto.subtle.exportKey('jwk', restored.key.cryptoKey); } catch { jwkExportFailed = true; }
    return {
      cryptoAvailable: typeof crypto.subtle?.encrypt === 'function',
      keyIds,
      activeKeyCount: activeRecords.length,
      restoredKeyId: restored.key.keyId,
      recoveredText: new TextDecoder().decode(recovered),
      attachmentExactBytes: equal(attachmentExpected, attachmentRecovered),
      ciphertextPreserved: existing.text ? equal(storedCiphertext, restoredCiphertext) : true,
      tamperRejected,
      wrongContextRejected,
      plaintextFieldsAbsent: !Object.prototype.hasOwnProperty.call(restored.record, 'plaintext') && !Object.prototype.hasOwnProperty.call(restored.attachment, 'plaintext'),
      binaryFields: { iv: restored.record.iv instanceof ArrayBuffer, aad: restored.record.aad instanceof ArrayBuffer, ciphertextAndTag: restored.record.ciphertextAndTag instanceof ArrayBuffer, ciphertextByteLength: restored.record.ciphertextByteLength === restored.record.ciphertextAndTag.byteLength, hasBase64Ciphertext: typeof restored.record.ciphertextAndTag === 'string' },
      extractable: restored.key.cryptoKey.extractable,
      usages: restored.key.cryptoKey.usages,
      rawExportFailed,
      jwkExportFailed,
    };
  }, PROBE_DATABASE);
}

test('Chrome persists a non-extractable CryptoKey in an isolated extension profile', async ({}, testInfo) => {
  test.setTimeout(120000);
  test.skip(!process.env.COPYNEXT_TEST_CHROMIUM, 'Set COPYNEXT_TEST_CHROMIUM to an installed Chromium/Chrome executable.');
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('crypto-profile');
  const launch = () => chromium.launchPersistentContext(profile, {
    headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  let context = await launch();
  try {
    const worker = await extensionWorker(context);
    const extensionId = new URL(worker.url()).host;
    const workerCrypto = await worker.evaluate(() => ({ available: typeof crypto?.subtle?.encrypt === 'function', worker: typeof Window === 'undefined' }));
    expect(workerCrypto).toMatchObject({ available: true, worker: true });
    let panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    const independentPanel = await context.newPage();
    await independentPanel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    const [first, independent] = await Promise.all([probe(panel), probe(independentPanel)]);
    expect(first.cryptoAvailable).toBe(true);
    expect(first.activeKeyCount).toBe(1);
    expect(first.keyIds).toHaveLength(1);
    expect(first.restoredKeyId).toBe(first.keyIds[0]);
    expect(first.recoveredText).toBe('synthetic ClipRelay foundation content');
    expect(first.attachmentExactBytes).toBe(true);
    expect(first.tamperRejected).toBe(true);
    expect(first.wrongContextRejected).toBe(true);
    expect(first.plaintextFieldsAbsent).toBe(true);
    expect(first.binaryFields).toEqual({ iv: true, aad: true, ciphertextAndTag: true, ciphertextByteLength: true, hasBase64Ciphertext: false });
    expect(first.extractable).toBe(false);
    expect(first.usages).toEqual(['encrypt', 'decrypt']);
    expect(first.rawExportFailed).toBe(true);
    expect(first.jwkExportFailed).toBe(true);
    expect(independent.keyIds).toEqual(first.keyIds);
    expect(independent.activeKeyCount).toBe(1);
    await independentPanel.close();

    await panel.close();

    await context.close();
    context = await launch();
    const restartedWorker = await extensionWorker(context);
    const restartedExtensionId = new URL(restartedWorker.url()).host;
    panel = await context.newPage();
    await panel.goto(`chrome-extension://${restartedExtensionId}/sidepanel.html`);
    const afterBrowserRestart = await probe(panel);
    expect(afterBrowserRestart.activeKeyCount).toBe(1);
    expect(afterBrowserRestart.restoredKeyId).toBe(first.keyIds[0]);
    expect(afterBrowserRestart.recoveredText).toBe('synthetic ClipRelay foundation content');
    expect(afterBrowserRestart.attachmentExactBytes).toBe(true);
    expect(afterBrowserRestart.ciphertextPreserved).toBe(true);
    expect(afterBrowserRestart.plaintextFieldsAbsent).toBe(true);
    await panel.close();
  } finally {
    await context.close();
  }
});

test('benchmarks isolated AES-GCM foundation with synthetic bounded payloads', async ({}, testInfo) => {
  test.setTimeout(180_000);
  test.skip(!process.env.COPYNEXT_TEST_CHROMIUM, 'Set COPYNEXT_TEST_CHROMIUM to an installed Chromium/Chrome executable.');
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('crypto-benchmark-profile');
  const context = await chromium.launchPersistentContext(profile, {
    headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = await extensionWorker(context);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
    const result = await page.evaluate(async () => {
      const sizes = [100 * 1024, 1024 * 1024, 5 * 1024 * 1024, 10 * 1024 * 1024, 20 * 1024 * 1024, 25 * 1024 * 1024];
      const samples = 3;
      const heapBefore = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null;
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) as CryptoKey;
      const fillRandom = (bytes: Uint8Array) => { for (let offset = 0; offset < bytes.length; offset += 65_536) crypto.getRandomValues(bytes.subarray(offset, Math.min(bytes.length, offset + 65_536))); };
      const toBase64 = (bytes: Uint8Array) => { let binary = ''; for (let offset = 0; offset < bytes.length; offset += 32_768) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + 32_768))); return btoa(binary); };
      const fromBase64 = (value: string) => { const binary = atob(value); const bytes = new Uint8Array(binary.length); for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index); return bytes; };
      const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);
      const stats = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b); return { medianMs: sorted[Math.floor(sorted.length / 2)]!, p95Ms: sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!, minMs: sorted[0]!, maxMs: sorted[sorted.length - 1]! }; };
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('cliprelay-phase2-crypto-benchmark', 2);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('usage')) request.result.createObjectStore('usage', { keyPath: 'id' }); if (!request.result.objectStoreNames.contains('envelopes')) request.result.createObjectStore('envelopes', { keyPath: 'id' }); };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => { const transaction = database.transaction('usage', 'readwrite'); transaction.objectStore('usage').put({ id: 'active', count: 0 }); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); });
      const reserve = () => new Promise<void>((resolve, reject) => { const transaction = database.transaction('usage', 'readwrite'); const store = transaction.objectStore('usage'); const request = store.get('active'); request.onsuccess = () => store.put({ id: 'active', count: (request.result?.count ?? 0) + 1 }); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); });
      const benchmark = async (size: number) => {
        const rows: Array<Record<string, number>> = [];
        for (let sample = 0; sample < samples; sample++) {
          const totalStarted = performance.now();
          const preparationStarted = performance.now();
          const plaintext = new Uint8Array(size);
          fillRandom(plaintext);
          const inputPreparationMs = performance.now() - preparationStarted;
          const reservationStarted = performance.now();
          await reserve();
          const reservationMs = performance.now() - reservationStarted;
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const encryptionStarted = performance.now();
          const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plaintext));
          const encryptionMs = performance.now() - encryptionStarted;
          const envelopeStarted = performance.now();
          const ciphertextBase64 = toBase64(ciphertext);
          const envelopeConstructionMs = performance.now() - envelopeStarted;
          const validationStarted = performance.now();
          const validatedCiphertext = fromBase64(ciphertextBase64);
          const envelopeValidationMs = performance.now() - validationStarted;
          const binaryEnvelopeConstructionStarted = performance.now();
          const binaryEnvelope = { id: `envelope-${size}-${sample}`, format: 'cliprelay.enc.v2', iv: iv.buffer, ciphertextAndTag: ciphertext.buffer, ciphertextByteLength: ciphertext.byteLength, generation: 0 };
          const binaryEnvelopeConstructionMs = performance.now() - binaryEnvelopeConstructionStarted;
          const binaryEnvelopeValidationStarted = performance.now();
          if (!(binaryEnvelope.iv instanceof ArrayBuffer) || !(binaryEnvelope.ciphertextAndTag instanceof ArrayBuffer) || binaryEnvelope.ciphertextAndTag.byteLength !== binaryEnvelope.ciphertextByteLength) throw new Error('Synthetic binary envelope validation failed.');
          const binaryEnvelopeValidationMs = performance.now() - binaryEnvelopeValidationStarted;
          const indexedDbWriteStarted = performance.now();
          await new Promise<void>((resolve, reject) => { const transaction = database.transaction('envelopes', 'readwrite'); transaction.objectStore('envelopes').put(binaryEnvelope); transaction.oncomplete = () => resolve(); transaction.onerror = () => reject(transaction.error); });
          const indexedDbWriteMs = performance.now() - indexedDbWriteStarted;
          const indexedDbReadStarted = performance.now();
          const storedBinaryEnvelope = await new Promise<any>((resolve, reject) => { const transaction = database.transaction('envelopes', 'readonly'); const request = transaction.objectStore('envelopes').get(binaryEnvelope.id); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
          const indexedDbReadMs = performance.now() - indexedDbReadStarted;
          if (!(storedBinaryEnvelope.ciphertextAndTag instanceof ArrayBuffer) || storedBinaryEnvelope.ciphertextAndTag.byteLength !== ciphertext.byteLength || !equal(new Uint8Array(storedBinaryEnvelope.ciphertextAndTag), ciphertext) || !equal(new Uint8Array(storedBinaryEnvelope.iv), iv)) throw new Error('Synthetic binary envelope was not preserved by IndexedDB.');
          const decryptionStarted = performance.now();
          const restored = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, validatedCiphertext));
          const decryptionMs = performance.now() - decryptionStarted;
          if (!equal(plaintext, restored)) throw new Error(`Synthetic byte mismatch at ${size} bytes.`);
          rows.push({ inputPreparationMs, reservationMs, encryptionMs, envelopeConstructionMs, envelopeValidationMs, binaryEnvelopeConstructionMs, binaryEnvelopeValidationMs, indexedDbWriteMs, indexedDbReadMs, decryptionMs, roundTripMs: performance.now() - totalStarted, ciphertextByteLength: ciphertext.byteLength, base64ByteLength: ciphertextBase64.length, binaryByteLength: ciphertext.byteLength });
        }
        return { size, samples, inputPreparation: stats(rows.map((row) => row.inputPreparationMs!)), reservation: stats(rows.map((row) => row.reservationMs!)), encryption: stats(rows.map((row) => row.encryptionMs!)), base64EnvelopeConstruction: stats(rows.map((row) => row.envelopeConstructionMs!)), base64EnvelopeValidation: stats(rows.map((row) => row.envelopeValidationMs!)), binaryEnvelopeConstruction: stats(rows.map((row) => row.binaryEnvelopeConstructionMs!)), binaryEnvelopeValidation: stats(rows.map((row) => row.binaryEnvelopeValidationMs!)), indexedDbWrite: stats(rows.map((row) => row.indexedDbWriteMs!)), indexedDbRead: stats(rows.map((row) => row.indexedDbReadMs!)), decryption: stats(rows.map((row) => row.decryptionMs!)), roundTrip: stats(rows.map((row) => row.roundTripMs!)), ciphertextByteLength: rows[0]!.ciphertextByteLength, base64ByteLength: rows[0]!.base64ByteLength, binaryByteLength: rows[0]!.binaryByteLength };
      };
      const attachmentResults = [];
      for (const size of sizes) attachmentResults.push(await benchmark(size));
      const multiStarted = performance.now();
      const multiPlaintexts = [10, 10, 10].map((megabytes) => { const bytes = new Uint8Array(megabytes * 1024 * 1024); fillRandom(bytes); return bytes; });
      const multiCiphertexts: Array<{ plaintext: Uint8Array; iv: Uint8Array; ciphertext: Uint8Array }> = [];
      for (const plaintext of multiPlaintexts) { await reserve(); const iv = crypto.getRandomValues(new Uint8Array(12)); multiCiphertexts.push({ plaintext, iv, ciphertext: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plaintext as unknown as BufferSource)) }); }
      for (const entry of multiCiphertexts) { if (entry.ciphertext.byteLength !== entry.plaintext.byteLength + 16) throw new Error('Synthetic multi-attachment size mismatch.'); const restored = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entry.iv as unknown as BufferSource, tagLength: 128 }, key, entry.ciphertext as unknown as BufferSource)); if (!equal(entry.plaintext, restored)) throw new Error('Synthetic multi-attachment byte mismatch.'); }
      const multiElapsedMs = performance.now() - multiStarted;
      const collectionResults = [];
      for (const count of [10, 100, 500, 1000]) {
        const payload = new TextEncoder().encode(JSON.stringify(Array.from({ length: count }, (_, index) => ({ id: `item-${index}`, content: `Synthetic collection item ${index}`, position: index }))));
        const measurements = [];
        for (let sample = 0; sample < samples; sample++) { await reserve(); const iv = crypto.getRandomValues(new Uint8Array(12)); const started = performance.now(); const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, payload as unknown as BufferSource); const restored = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext)); if (!equal(payload, restored)) throw new Error(`Synthetic collection mismatch at ${count} items.`); measurements.push(performance.now() - started); }
        collectionResults.push({ items: count, plaintextBytes: payload.byteLength, duration: stats(measurements) });
      }
      const heapAfter = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null;
      return { samples, attachments: attachmentResults, multiAttachment: { count: multiPlaintexts.length, totalBytes: multiPlaintexts.reduce((sum, value) => sum + value.byteLength, 0), elapsedMs: multiElapsedMs }, collections: collectionResults, heapBefore, heapAfter };
    });
    console.log(JSON.stringify({ cryptoBenchmark: result }));
    expect(result.samples).toBe(3);
    expect(result.attachments).toHaveLength(6);
    expect(result.multiAttachment.totalBytes).toBeLessThanOrEqual(50 * 1024 * 1024);
    expect(result.collections.map((entry) => entry.items)).toEqual([10, 100, 500, 1000]);
  } finally {
    await context.close();
  }
});
