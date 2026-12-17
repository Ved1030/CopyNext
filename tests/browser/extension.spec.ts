import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';

test('built extension captures, reconnects, and transfers without submitting', async ({}, testInfo) => {
  test.setTimeout(120000);
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('isolated-profile');
  const launch = () => chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  let context = await launch();
  try {
    const unexpectedNetworkRequests: string[] = [];
    context.on('request', (request) => {
      const url = request.url();
      if (/^https?:/i.test(url) && !url.startsWith('http://copynext.test/')) unexpectedNetworkRequests.push(url);
    });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    const page = await context.newPage();
    await page.route('http://copynext.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body><p id="selection">Exact selected text</p><article data-chatgpt-assistant-response><div contenteditable="true" id="writing">Leave this unchanged</div></article><form onsubmit="event.preventDefault();document.body.dataset.submitted=\'yes\'"><div contenteditable="true" role="textbox" aria-label="Message" id="composer">Existing</div><input id="upload" type="file" multiple onchange="this.dataset.changeEvents=String(Number(this.dataset.changeEvents||0)+1)"><button type="submit">Send</button></form></body></html>' }));
    await page.goto('http://copynext.test/');
    const tabId = await worker.evaluate(async () => {
      const tabs = await (globalThis as any).chrome.tabs.query({});
      return tabs.find((t: any) => t.url === 'http://copynext.test/').id as number;
    });
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    // Keep the synthetic destination as the active tab while the background
    // applies consent. In a real side panel, the browser's active tab remains
    // the destination page; a standalone Playwright page would otherwise make
    // the extension page the active tab and leave the content script blocked.
    await expect(panel.getByText('Privacy and data use')).toBeVisible();
    await panel.getByRole('button', { name: 'Agree & Continue' }).click();
    const connect = () => panel.evaluate((id) => (globalThis as any).chrome.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: id } }), tabId);
    const connection = await connect();
    expect(connection, JSON.stringify(connection)).toMatchObject({ ok: true });
    await panel.getByText('Create your first collection').waitFor();
    await panel.getByRole('button', { name: /Create collection/i }).click();
    await panel.getByLabel('Collection name').fill('Prompt captures');
    await panel.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(panel.getByText('Prompt captures')).toBeVisible();
    await panel.getByRole('button', { name: 'Settings' }).click();
    await panel.getByRole('checkbox', { name: 'Temporarily retain composer attachments' }).check();
    await panel.getByRole('button', { name: 'Close settings' }).click();
    const send = (message: any) => worker.evaluate(({ tabId, message }) => (globalThis as any).chrome.tabs.sendMessage(tabId, message, { frameId: 0 }), { tabId, message });
    await page.bringToFront();
    await send({ type: 'PRIVACY_CONSENT_UPDATED', accepted: true });
    await page.locator('#composer').fill('');
    await page.locator('#upload').setInputFiles([]);
    expect(await send({ type: 'CAPTURE_PROMPT' })).toMatchObject({ ok: false, error: 'The composer is empty.' });
    await page.evaluate(() => {
      const range = document.createRange(); range.selectNodeContents(document.querySelector('#selection')!);
      window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range);
    });
    expect(await send({ type: 'CAPTURE_SELECTION' })).toMatchObject({ ok: true, capture: { content: 'Exact selected text' } });
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=';
    expect(await send({ type: 'CAPTURE_IMAGE', payload: { url: `data:image/png;base64,${png}` } })).toMatchObject({ ok: true, capture: { content: '', attachments: [{ dataBase64: png, mimeType: 'image/png' }] } });
    await page.locator('#composer').evaluate((element) => { element.innerHTML = 'Complete unsent prompt<br>with multiple attachments'; element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); });
    const promptPdf = Buffer.from('%PDF-prompt-fixture');
    const promptImage = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    await page.locator('#upload').setInputFiles([
      { name: 'prompt.pdf', mimeType: 'application/pdf', buffer: promptPdf },
      { name: 'prompt.png', mimeType: 'image/png', buffer: promptImage },
    ]);
    const promptCapture = await send({ type: 'CAPTURE_PROMPT' });
    expect(promptCapture, JSON.stringify(promptCapture)).toMatchObject({ ok: true, capture: { type: 'prompt', content: 'Complete unsent prompt\nwith multiple attachments' } });
    expect(promptCapture.capture.attachments.map((attachment: { filename: string; mimeType: string; size: number; dataBase64: string }) => ({ filename: attachment.filename, mimeType: attachment.mimeType, size: attachment.size }))).toEqual([
      { filename: 'prompt.pdf', mimeType: 'application/pdf', size: promptPdf.length },
      { filename: 'prompt.png', mimeType: 'image/png', size: promptImage.length },
    ]);
    expect(Buffer.from(promptCapture.capture.attachments[0].dataBase64, 'base64')).toEqual(promptPdf);
    expect(Buffer.from(promptCapture.capture.attachments[1].dataBase64, 'base64')).toEqual(promptImage);
    expect(await page.getAttribute('body', 'data-submitted')).toBeNull();
    const runtimeBeforeHydration = await send({ type: 'GET_TRANSFER_DIAGNOSTICS' });
    // Production builds intentionally disable diagnostics. Byte assertions below
    // exercise retention through the public capture path in either build.
    expect(runtimeBeforeHydration.ok).toBe(false);
    await page.locator('#composer').evaluate((element) => {
      const form = element.closest('form')!;
      for (const [id, name] of [['retained-pdf', 'prompt.pdf'], ['retained-image', 'prompt.png']] as const) {
        const card = document.createElement('div');
        card.id = id;
        card.dataset.testid = 'attachment-card';
        card.textContent = name;
        form.appendChild(card);
      }
    });
    // A reused picker may retain only the last selection while both cards
    // remain visible. Allow the observer to synchronize before replacement.
    await page.locator('#upload').evaluate((input: HTMLInputElement) => {
      const transfer = new DataTransfer();
      transfer.items.add(input.files![1]!);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    // Simulate ChatGPT clearing/replacing its upload input and composer node
    // after hydration. Retained original File references must survive this.
    await page.locator('#upload').evaluate((input) => input.remove());
    await page.locator('#composer').evaluate((element) => {
      const replacement = element.cloneNode(true);
      element.replaceWith(replacement);
    });
    const retainedCapture = await send({ type: 'CAPTURE_PROMPT' });
    expect(retainedCapture.capture?.attachments?.length, JSON.stringify(retainedCapture.unavailable)).toBe(2);
    expect(retainedCapture, JSON.stringify(retainedCapture)).toMatchObject({ ok: true, capture: { content: 'Complete unsent prompt\nwith multiple attachments' } });
    expect(retainedCapture.capture!.attachments!.map((attachment: { filename: string }) => attachment.filename)).toEqual(['prompt.pdf', 'prompt.png']);
    expect(Buffer.from(retainedCapture.capture!.attachments![0]!.dataBase64, 'base64')).toEqual(promptPdf);
    expect(Buffer.from(retainedCapture.capture!.attachments![1]!.dataBase64, 'base64')).toEqual(promptImage);
    // An input removed after registration still delivers its native change
    // event to its own listeners even though it no longer bubbles to document.
    await page.locator('form').evaluate(async (form) => {
      const input = document.createElement('input');
      input.type = 'file';
      form.appendChild(input);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const transfer = new DataTransfer();
      transfer.items.add(new File(['%PDF-detached'], 'detached.pdf', { type: 'application/pdf' }));
      input.files = transfer.files;
      input.remove();
      input.dispatchEvent(new Event('change', { bubbles: true }));
      const card = document.createElement('div');
      card.dataset.testid = 'attachment-card';
      card.textContent = 'detached.pdf';
      form.appendChild(card);
    });
    const detachedCapture = await send({ type: 'CAPTURE_PROMPT' });
    expect(detachedCapture.capture?.attachments?.some((a: { filename: string; dataBase64: string }) => a.filename === 'detached.pdf' && Buffer.from(a.dataBase64, 'base64').toString() === '%PDF-detached')).toBe(true);
    const runtimeAfterHydration = await send({ type: 'GET_TRANSFER_DIAGNOSTICS' });
    expect(runtimeAfterHydration.ok).toBe(false);
    await page.locator('#retained-pdf').evaluate((element) => element.remove());
    await page.locator('#retained-image').evaluate((element) => element.remove());
    await page.locator('form').evaluate((form) => {
      const input = document.createElement('input');
      input.id = 'upload';
      input.type = 'file';
      input.multiple = true;
      input.setAttribute('onchange', "this.dataset.changeEvents=String(Number(this.dataset.changeEvents||0)+1)");
      form.appendChild(input);
    });
    await page.locator('#composer').fill('Existing');
    await page.locator('#upload').setInputFiles([]);
    await worker.evaluate((tabId) => (globalThis as any).chrome.scripting.executeScript({ target: { tabId }, func: () => (window as any).__copynextCleanup?.() }), tabId);
    expect(await connect()).toMatchObject({ ok: true });
    expect(await send({ type: 'PING' })).toMatchObject({ ok: true, protocol: 2 });
    const transfer = await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'browser-test', text: 'Selected text', mode: 'append', attachments: [{ filename: 'fixture.pdf', mimeType: 'application/pdf', dataBase64: btoa('%PDF-fixture') }] } });
    expect(transfer, JSON.stringify({ transfer, editor: await page.locator('#composer').innerText() })).toMatchObject({ ok: false, textInserted: true, attachments: [{ ok: false, status: 'pending' }] });
    expect(await page.locator('#composer').innerText()).toMatch(/^Existing\n{2,}Selected text$/);
    await expect(page.locator('#writing')).toHaveText('Leave this unchanged');
    expect(await page.locator('input[type=file]').evaluate((input: HTMLInputElement) => input.files![0]!.text())).toBe('%PDF-fixture');
    const changeEventsAfterFirstTransfer = await page.locator('#upload').getAttribute('data-change-events');
    const duplicateDelivery = await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'browser-test', text: 'Selected text', mode: 'append', attachments: [{ filename: 'fixture.pdf', mimeType: 'application/pdf', dataBase64: btoa('%PDF-fixture') }] } });
    expect(duplicateDelivery).toMatchObject({ operationId: 'browser-test', textInserted: true, attachments: [{ status: 'pending' }] });
    expect(await page.locator('#upload').getAttribute('data-change-events')).toBe(changeEventsAfterFirstTransfer);
    expect(await page.getAttribute('body', 'data-submitted')).toBeNull();
    console.log('Verified connection recovery, selection, mixed insertion and no submission.');
    const attachmentOnly = await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'image-only', text: '', mode: 'append', attachments: [{ filename: 'image.png', mimeType: 'image/png', dataBase64: png }] } });
    expect(attachmentOnly).toMatchObject({ ok: false, textInserted: false, attachments: [{ ok: false, status: 'pending' }] });
    expect(await page.locator('input[type=file]').evaluate((input: HTMLInputElement) => Array.from(input.files!, (file) => file.name))).toEqual(['fixture.pdf', 'image.png']);
    expect(await send({ type: 'TRANSFER_TO_PAGE', payload: { operationId: 'replace', text: 'Replacement', mode: 'replace', attachments: [] } })).toMatchObject({ ok: true, textInserted: true });
    await expect(page.locator('#composer')).toHaveText('Replacement');
    console.log('Verified attachment-only insertion, existing FileList preservation and replace.');
    await page.locator('#composer').evaluate((element) => { element.innerHTML = 'Saved from the Quick Capture button<br>with a file'; element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' })); });
    await page.locator('#upload').setInputFiles({ name: 'button-capture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-button-fixture') });
    await page.bringToFront();
    await panel.getByRole('button', { name: 'Save prompt', exact: true }).click();
    await expect(panel.getByText('Saved from the Quick Capture button', { exact: false })).toBeVisible();
    await expect(panel.getByText('button-capture.pdf', { exact: true }).first()).toBeVisible();
    expect(await page.getAttribute('body', 'data-submitted')).toBeNull();
    const image = await worker.evaluate(async () => {
      const tab = (await (globalThis as any).chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      return (globalThis as any).chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    });
    expect(image).toMatch(/^data:image\/png;base64,/);
    expect(unexpectedNetworkRequests).toEqual([]);
    console.log('Verified Chrome visible-tab PNG capture.');
  } finally { await context.close(); }
});
