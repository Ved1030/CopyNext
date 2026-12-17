import { chromium, expect, test } from '@playwright/test';
import path from 'node:path';

test('standalone diagnostic build responds without a dev server', async ({}, testInfo) => {
  const extension = path.resolve('.output/chrome-mv3-diagnostic');
  const context = await chromium.launchPersistentContext(testInfo.outputPath('diagnostic-profile'), {
    channel: 'chromium', headless: true, executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
    await panel.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ type: 'SET_PRIVACY_CONSENT', payload: { decision: 'accepted' } }));
    const page = await context.newPage();
    await page.route('https://chatgpt.com/**', route => route.fulfill({ contentType: 'text/html', body: '<textarea aria-label="Message"></textarea>' }));
    await page.goto('https://chatgpt.com/');
    const result = await worker.evaluate(async () => {
      const chromeApi = (globalThis as any).chrome;
      const [tab] = await chromeApi.tabs.query({ url: 'https://chatgpt.com/*' });
      const ping = await chromeApi.tabs.sendMessage(tab.id, { type: 'PING' }, { frameId: 0 });
      const diagnostics = await chromeApi.tabs.sendMessage(tab.id, { type: 'GET_TRANSFER_DIAGNOSTICS' }, { frameId: 0 });
      return { ping, diagnostics, extensionId: chromeApi.runtime.id };
    });
    expect(result.ping.ok).toBe(true);
    expect(result.diagnostics).toMatchObject({ ok: true, diagnostics: { buildMode: 'diagnostic', extensionId: result.extensionId, receiverReady: true } });
  } finally { await context.close(); }
});
