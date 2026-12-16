import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';

const sizes = [100 * 1024, 1024 * 1024, 5 * 1024 * 1024, 10 * 1024 * 1024, 20 * 1024 * 1024];
const collectionSizes = [10, 100, 500, 1000];

function base64ForSize(size: number): string {
  return Buffer.alloc(size, 0x61).toString('base64');
}

async function seedCollection(page: import('@playwright/test').Page, count: number) {
  await page.evaluate((itemCount) => new Promise<void>((resolve, reject) => {
    // Dexie maps its logical schema versions to a native IndexedDB version;
    // open the already-created database without forcing a lower native version.
    const request = indexedDB.open('copynext');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction(['collections', 'items', 'attachments'], 'readwrite');
      const collectionId = `perf-collection-${itemCount}`;
      const timestamp = Date.now();
      transaction.objectStore('collections').put({ id: collectionId, name: `Performance ${itemCount}`, createdAt: timestamp, updatedAt: timestamp });
      for (let index = 0; index < itemCount; index++) {
        const itemId = `${collectionId}-item-${index}`;
        transaction.objectStore('items').put({ id: itemId, collectionId, type: 'file', content: `Synthetic item ${index}`, position: index, createdAt: timestamp, updatedAt: timestamp });
        transaction.objectStore('attachments').put({ id: `${itemId}-attachment`, itemId, filename: `synthetic-${index}.bin`, mimeType: 'application/octet-stream', size: 1024, blob: new Blob([new Uint8Array(1024)]), createdAt: timestamp });
      }
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  }), count);
}

test('controlled transfer performance benchmark', async ({}, testInfo) => {
  test.setTimeout(180000);
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('performance-profile');
  const launchStarted = performance.now();
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });

  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const serviceWorkerMs = performance.now() - launchStarted;
    const extensionId = new URL(worker.url()).host;
    const destination = await context.newPage();
    await destination.route('http://cliprelay-perf.test/**', (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html><body>
        <form><div id="composer" contenteditable="true" role="textbox" aria-label="Message"></div>
        <input id="upload" type="file" multiple onchange="for (const file of this.files) { const chip = document.createElement('span'); chip.dataset.filename = file.name; chip.textContent = file.name; document.body.appendChild(chip); }">
        </form>
      </body></html>`,
    }));
    const destinationStarted = performance.now();
    await destination.goto('http://cliprelay-perf.test/');
    const destinationLoadMs = performance.now() - destinationStarted;
    const tabId = await worker.evaluate(async () => {
      const tabs = await (globalThis as any).chrome.tabs.query({});
      return tabs.find((tab: any) => tab.url === 'http://cliprelay-perf.test/').id as number;
    });
    const panel = await context.newPage();
    const panelStarted = performance.now();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await destination.bringToFront();
    expect(await panel.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ type: 'SET_PRIVACY_CONSENT', payload: { decision: 'accepted' } }))).toMatchObject({ ok: true });
    await panel.reload();
    await panel.getByText('Quick capture').waitFor();
    const sidePanelInitMs = performance.now() - panelStarted;
    const send = (message: any) => worker.evaluate(({ tabId: id, message: request }) => (globalThis as any).chrome.tabs.sendMessage(id, request, { frameId: 0 }), { tabId, message });

    const connectionStarted = performance.now();
    await panel.evaluate((id) => (globalThis as any).chrome.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: id } }), tabId);
    const contentReadyMs = performance.now() - connectionStarted;
    const discoveryStarted = performance.now();
    const platform = await send({ type: 'GET_PLATFORM_INFO' });
    const composerDiscoveryMs = performance.now() - discoveryStarted;
    expect(platform).toMatchObject({ ok: true, canInsertText: true, canAttachFiles: true });

    const heapBefore = await destination.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null);
    const transfers: Array<{ size: number; elapsedMs: number; status: string | undefined }> = [];
    for (const size of sizes) {
      console.log(`Starting synthetic transfer: ${size} bytes`);
      const started = performance.now();
      const result = await send({
        type: 'TRANSFER_TO_PAGE',
        payload: {
          operationId: `performance-${size}`,
          text: '',
          mode: 'append',
          attachments: [{ filename: `fixture-${size}.bin`, mimeType: 'application/octet-stream', dataBase64: base64ForSize(size) }],
        },
      });
      console.log(`Completed synthetic transfer: ${size} bytes`);
      transfers.push({ size, elapsedMs: performance.now() - started, status: result.attachments?.[0]?.status });
      expect(result.attachments?.[0]?.status).toBe('verified');
    }
    const multiStarted = performance.now();
    const multiResult = await send({
      type: 'TRANSFER_TO_PAGE',
      payload: {
        operationId: 'performance-multiple',
        text: '',
        mode: 'append',
        attachments: [1, 2, 3].map((index) => ({ filename: `multi-${index}.bin`, mimeType: 'application/octet-stream', dataBase64: base64ForSize(1024 * 1024) })),
      },
    });
    expect(multiResult.attachments?.every((attachment: { status?: string }) => attachment.status === 'verified')).toBe(true);
    const heapAfter = await destination.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null);
    console.log(JSON.stringify({ serviceWorkerMs, destinationLoadMs, sidePanelInitMs, contentReadyMs, composerDiscoveryMs, transfers, multipleAttachmentsMs: performance.now() - multiStarted, heapBefore, heapAfter }));
  } finally {
    await context.close();
  }
});

test('isolated large-collection loading benchmark', async ({}, testInfo) => {
  test.setTimeout(180000);
  const extension = path.resolve('.output/chrome-mv3');
  const measurements: Array<{ items: number; loadMs: number; heapBefore: number | null; heapAfter: number | null }> = [];
  for (const count of collectionSizes) {
    const profile = testInfo.outputPath(`collection-profile-${count}`);
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const panel = await context.newPage();
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
      await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      expect(await panel.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ type: 'SET_PRIVACY_CONSENT', payload: { decision: 'accepted' } }))).toMatchObject({ ok: true });
      await panel.reload();
      await panel.getByText('Quick capture').waitFor();
      await seedCollection(panel, count);
      const heapBefore = await panel.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null);
      const started = performance.now();
      await panel.reload();
      await panel.getByText(`Performance ${count}`).waitFor();
      await panel.getByText(`Synthetic item ${count - 1}`).waitFor();
      measurements.push({ items: count, loadMs: performance.now() - started, heapBefore, heapAfter: await panel.evaluate(() => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null) });
    } finally {
      await context.close();
    }
  }
  console.log(JSON.stringify({ collectionMeasurements: measurements }));
});
