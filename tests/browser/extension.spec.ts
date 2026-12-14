import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';

test('built extension captures, reconnects, and transfers without submitting', async ({}, testInfo) => {
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('isolated-profile');
  const launch = () => chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  let context = await launch();
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    const page = await context.newPage();
    await page.route('http://copynext.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body><p id="selection">Exact selected text</p><article data-chatgpt-assistant-response><div contenteditable="true" id="writing">Leave this unchanged</div></article><form onsubmit="event.preventDefault();document.body.dataset.submitted=\'yes\'"><div contenteditable="true" role="textbox" aria-label="Message" id="composer">Existing</div><input type="file" multiple><button type="submit">Send</button></form></body></html>' }));
    await page.goto('http://copynext.test/');
    const tabId = await worker.evaluate(async () => {
      const tabs = await (globalThis as any).chrome.tabs.query({});
      return tabs.find((t: any) => t.url === 'http://copynext.test/').id as number;
    });
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    const connect = () => panel.evaluate((id) => (globalThis as any).chrome.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: id } }), tabId);
    const connection = await connect();
    expect(connection, JSON.stringify(connection)).toMatchObject({ ok: true });
    const send = (message: any) => worker.evaluate(({ tabId, message }) => (globalThis as any).chrome.tabs.sendMessage(tabId, message, { frameId: 0 }), { tabId, message });
    await page.bringToFront();
    await page.evaluate(() => {
      const range = document.createRange(); range.selectNodeContents(document.querySelector('#selection')!);
      window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range);
    });
    expect(await send({ type: 'CAPTURE_SELECTION' })).toMatchObject({ ok: true, capture: { content: 'Exact selected text' } });
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=';
    expect(await send({ type: 'CAPTURE_IMAGE', payload: { url: `data:image/png;base64,${png}` } })).toMatchObject({ ok: true, capture: { content: '', attachments: [{ dataBase64: png, mimeType: 'image/png' }] } });
    // Remove the extension's listeners, simulating a missing receiver after reload.
    await worker.evaluate((tabId) => (globalThis as any).chrome.scripting.executeScript({ target: { tabId }, func: () => (window as any).__copynextCleanup?.() }), tabId);
    expect(await connect()).toMatchObject({ ok: true });
    expect(await send({ type: 'PING' })).toMatchObject({ ok: true, protocol: 2 });
    const transfer = await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'browser-test', text: 'Selected text', mode: 'append', attachments: [{ filename: 'fixture.pdf', mimeType: 'application/pdf', dataBase64: btoa('%PDF-fixture') }] } });
    expect(transfer, JSON.stringify({ transfer, editor: await page.locator('#composer').innerText() })).toMatchObject({ ok: true, textInserted: true, attachments: [{ ok: true, status: 'attempted' }] });
    expect(await page.locator('#composer').innerText()).toMatch(/^Existing\n{2,}Selected text$/);
    await expect(page.locator('#writing')).toHaveText('Leave this unchanged');
    expect(await page.locator('input[type=file]').evaluate((input: HTMLInputElement) => input.files![0]!.text())).toBe('%PDF-fixture');
    expect(await page.getAttribute('body', 'data-submitted')).toBeNull();
    console.log('Verified connection recovery, selection, mixed insertion and no submission.');
    const attachmentOnly = await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'image-only', text: '', mode: 'append', attachments: [{ filename: 'image.png', mimeType: 'image/png', dataBase64: png }] } });
    expect(attachmentOnly).toMatchObject({ ok: true, textInserted: false });
    expect(await page.locator('input[type=file]').evaluate((input: HTMLInputElement) => Array.from(input.files!, (file) => file.name))).toEqual(['fixture.pdf', 'image.png']);
    expect(await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'replace', text: 'Replacement', mode: 'replace', attachments: [] } })).toMatchObject({ ok: true, textInserted: true });
    await expect(page.locator('#composer')).toHaveText('Replacement');
    console.log('Verified attachment-only insertion, existing FileList preservation and replace.');
    const image = await worker.evaluate(async () => {
      const tab = (await (globalThis as any).chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      return (globalThis as any).chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    });
    expect(image).toMatch(/^data:image\/png;base64,/);
    console.log('Verified Chrome visible-tab PNG capture.');
    // Exercise the real panel and IndexedDB in this isolated browser profile.
    await panel.bringToFront();
    await panel.getByPlaceholder('New collection name').fill('Browser regression');
    await panel.getByRole('button', { name: 'New', exact: true }).click();
    console.log('Created isolated test collection.');
    await panel.locator('input[type=file]').setInputFiles({ name: 'original.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-original') });
    await expect(panel.getByText('File saved.', { exact: true })).toBeVisible();
    await worker.evaluate(({ png }) => (globalThis as any).chrome.storage.local.set({ copynext_pending_capture: { type: 'screenshot', content: '', attachments: [{ filename: 'captured.png', mimeType: 'image/png', dataBase64: png, size: atob(png).length }] } }), { png });
    await panel.getByRole('button', { name: 'Save to selected collection', exact: true }).click();
    await expect(panel.getByText('Captured content saved.', { exact: true })).toBeVisible();
    await panel.reload();
    await expect(panel.getByText('original.pdf').first()).toBeVisible();
    expect(await panel.locator('input[type=checkbox]:checked').count()).toBe(0);
    await context.close();
    context = await launch();
    const reopened = await context.newPage();
    await reopened.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(reopened.getByText('original.pdf').first()).toBeVisible();
    await expect(reopened.getByText('captured.png').first()).toBeVisible();
  } finally { await context.close(); }
});
