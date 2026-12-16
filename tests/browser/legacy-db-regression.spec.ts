import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';

async function seedLegacyV2(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const deleteRequest = indexedDB.deleteDatabase('copynext');
      deleteRequest.onerror = () => reject(deleteRequest.error);
      deleteRequest.onblocked = () => reject(new Error('Legacy database delete was blocked.'));
      deleteRequest.onsuccess = () => resolve();
    });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('copynext', 2);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('collections')) database.createObjectStore('collections', { keyPath: 'id' });
        if (!database.objectStoreNames.contains('items')) database.createObjectStore('items', { keyPath: 'id' });
        if (!database.objectStoreNames.contains('attachments')) database.createObjectStore('attachments', { keyPath: 'id' });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction(['collections', 'items', 'attachments'], 'readwrite');
        transaction.objectStore('collections').put({ id: 'legacy-col', name: 'Legacy collection', description: 'v2 fixture', createdAt: 1, updatedAt: 1 });
        transaction.objectStore('items').put({ id: 'legacy-item', collectionId: 'legacy-col', type: 'text', content: 'Legacy item', position: 0, createdAt: 2, updatedAt: 2 });
        transaction.objectStore('attachments').put({ id: 'legacy-file', itemId: 'legacy-item', filename: 'legacy.pdf', mimeType: 'application/pdf', size: 8, blob: new Blob([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55])], { type: 'application/pdf' }), createdAt: 2, checksum: 'legacy-checksum' });
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  });
}

async function seedPartialV3(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('copynext');
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Partial v3 database delete was blocked.'));
      request.onsuccess = () => resolve();
    });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('copynext', 3);
      request.onupgradeneeded = () => {
        const database = request.result;
        for (const name of ['collections', 'items', 'attachments', 'encryptedCollections', 'encryptedItems', 'encryptedAttachments']) {
          if (database.objectStoreNames.contains(name)) continue;
          const store = database.createObjectStore(name, { keyPath: 'id' });
          if (name === 'items') store.createIndex('collectionId', 'collectionId');
          if (name === 'attachments') store.createIndex('itemId', 'itemId');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction(['collections', 'items', 'attachments'], 'readwrite');
        transaction.objectStore('collections').put({ id: 'partial-v3-col', name: 'Partial v3 collection', createdAt: 1, updatedAt: 1 });
        transaction.objectStore('items').put({ id: 'partial-v3-item', collectionId: 'partial-v3-col', type: 'text', content: 'Partial v3 item', position: 0, createdAt: 2, updatedAt: 2 });
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  });
}

test('normal production build upgrades a populated legacy v2 database without IndexedDB errors', async ({}, testInfo) => {
  test.setTimeout(120_000);
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('legacy-v2-profile');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const errors: string[] = [];
  context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    const seedPage = await context.newPage();
    await seedPage.goto(`chrome-extension://${extensionId}/manifest.json`);
    await seedLegacyV2(seedPage);
    await seedPage.close();

    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(panel.getByText('Privacy and data use')).toBeVisible();
    await panel.getByRole('button', { name: 'Agree & Continue' }).click();
    await expect(panel.getByText('Legacy collection')).toBeVisible();
    await panel.getByRole('button', { name: /Create collection|New collection|Add collection/i }).first().click({ timeout: 5000 });
    await panel.getByLabel('Collection name').fill('Upgraded collection');
    await panel.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(panel.getByText('Upgraded collection')).toBeVisible();
    await panel.getByRole('button', { name: 'Add a note' }).click();
    await panel.getByLabel('Note').fill('Normal production note after legacy upgrade');
    await panel.getByRole('button', { name: 'Save note' }).click();
    await expect(panel.getByText('Normal production note after legacy upgrade')).toBeVisible();
    const droppedBytes = [37, 80, 68, 70, 45, 49, 46, 55, 10];
    await panel.evaluate((bytes) => {
      const target = Array.from(document.querySelectorAll('section')).find((section) => section.textContent?.includes('Items'));
      if (!target) throw new Error('Items area was not found.');
      const dataTransfer = new DataTransfer();
      const file = new File([new Uint8Array(bytes)], 'dropped.pdf', { type: 'application/pdf' });
      dataTransfer.items.add(file);
      dataTransfer.items.add(file);
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    }, droppedBytes);
    await expect(panel.getByText('dropped.pdf', { exact: true }).first()).toBeVisible();
    const droppedRecord = await panel.evaluate(async () => {
      const result = await new Promise<{ size: number; bytes: number[]; count: number }>((resolve, reject) => {
        const request = indexedDB.open('copynext');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction(['attachments'], 'readonly');
          const getAll = transaction.objectStore('attachments').getAll();
          getAll.onerror = () => reject(getAll.error);
          getAll.onsuccess = async () => {
            const matches = (getAll.result as Array<{ filename: string; blob: Blob }>).filter((value) => value.filename === 'dropped.pdf');
            const bytes = matches[0] ? Array.from(new Uint8Array(await matches[0].blob.arrayBuffer())) : [];
            resolve({ size: matches[0]?.blob.size ?? 0, bytes, count: matches.length });
          };
        };
      });
      return result;
    });
    expect(droppedRecord).toEqual({ size: droppedBytes.length, bytes: droppedBytes, count: 1 });
    expect(errors).not.toContain(expect.stringContaining('objectStore'));
  } finally {
    await context.close();
  }
});

test('normal production build repairs a partial native v3 database without deleting plaintext records', async ({}, testInfo) => {
  test.setTimeout(120_000);
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('partial-v3-profile');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const errors: string[] = [];
  context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    const seedPage = await context.newPage();
    await seedPage.goto(`chrome-extension://${extensionId}/manifest.json`);
    await seedPartialV3(seedPage);
    await seedPage.close();
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(panel.getByText('Privacy and data use')).toBeVisible();
    await panel.getByRole('button', { name: 'Agree & Continue' }).click();
    await expect(panel.getByText('Partial v3 collection')).toBeVisible();
    const stores = await panel.evaluate(() => new Promise<string[]>((resolve, reject) => {
      const request = indexedDB.open('copynext');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => { const database = request.result; const names = Array.from(database.objectStoreNames); database.close(); resolve(names); };
    }));
    expect(stores).toEqual(expect.arrayContaining(['collections', 'items', 'attachments', 'encryptedCollections', 'encryptedItems', 'encryptedAttachments', 'encryptionMeta', 'encryptedPending']));
    expect(errors.filter((error) => /objectStore|NotFoundError/i.test(error))).toEqual([]);
  } finally {
    await context.close();
  }
});
