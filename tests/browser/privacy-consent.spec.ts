import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';

test('privacy consent blocks capture boundaries, persists, and preserves collections on withdrawal', async ({}, testInfo) => {
  test.setTimeout(120000);
  const extension = path.resolve('.output/chrome-mv3');
  const profile = testInfo.outputPath('isolated-profile');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    const page = await context.newPage();
    await page.route('http://copynext.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<html><body><textarea id="composer"></textarea></body></html>' }));
    await page.goto('http://copynext.test/');
    const tabId = await worker.evaluate(async () => {
      const tabs = await (globalThis as any).chrome.tabs.query({});
      return tabs.find((tab: any) => tab.url === 'http://copynext.test/').id as number;
    });
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(panel.getByText('Privacy and data use')).toBeVisible();

    const directCapture = await worker.evaluate((id) => (globalThis as any).chrome.tabs.sendMessage(id, { type: 'CAPTURE_SELECTION' }, { frameId: 0 }), tabId);
    expect(directCapture).toMatchObject({ ok: false });
    expect(String(directCapture.error)).toContain('Privacy consent');
    const blockedConnection = await panel.evaluate((id) => (globalThis as any).chrome.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: id } }), tabId);
    expect(blockedConnection).toMatchObject({ ok: false });

    await panel.getByRole('button', { name: 'Decline' }).click();
    await expect(panel.getByText('Consent is declined.')).toBeVisible();
    await panel.getByRole('button', { name: 'Agree & Continue' }).click();
    await expect(panel.getByText('Create your first collection')).toBeVisible();

    await panel.getByRole('button', { name: '+ Create collection' }).click();
    await panel.getByLabel('Collection name').fill('Keep me');
    await panel.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(panel.getByText('Keep me')).toBeVisible();

    await panel.getByRole('button', { name: 'Settings' }).click();
    await panel.getByRole('button', { name: 'Withdraw privacy consent' }).click();
    await expect(panel.getByText('Consent is declined.')).toBeVisible();
    await panel.getByRole('button', { name: 'Agree & Continue' }).click();
    await expect(panel.getByText('Keep me')).toBeVisible();
  } finally {
    await context.close();
  }
});
