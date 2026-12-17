import { test, expect, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import path from 'node:path';

async function extensionWorker(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 30_000 });
}

async function command(page: Page, commandName: string) {
  return page.evaluate(async (commandValue) => (globalThis as any).chrome.runtime.sendMessage({ type: 'ENCRYPTED_STORAGE_TEST', payload: { command: commandValue } }), commandName);
}

test('isolated encrypted repositories migrate, resume and preserve exact bytes', async ({}, testInfo) => {
  test.setTimeout(120_000);
  const extension = path.resolve('.output/chrome-mv3-test');
  const profile = testInfo.outputPath('encrypted-repository-profile');
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    executablePath: process.env.COPYNEXT_TEST_CHROMIUM,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = await extensionWorker(context);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
    expect(await command(page, 'seed')).toMatchObject({ ok: true, result: { seeded: true } });
    const migration = await command(page, 'interrupt-and-resume');
    if (!migration.ok) throw new Error(`Encrypted migration harness failed: ${JSON.stringify(migration)}`);
    expect(migration).toMatchObject({ ok: true, result: { interrupted: true, afterFailure: { plaintext: 3, encrypted: 1 }, resumed: { state: 'complete' }, plaintextAfterResume: 0 } });
    const snapshot = await command(page, 'snapshot');
    expect(snapshot).toMatchObject({ ok: true, result: { plaintext: 0, encrypted: 3 } });
    expect(snapshot.result.collectionKeys).toEqual(expect.arrayContaining(['id', 'createdAt', 'updatedAt', 'payload']));
    expect(snapshot.result.itemKeys).toEqual(expect.arrayContaining(['id', 'collectionId', 'position', 'createdAt', 'updatedAt', 'payload']));
    expect(snapshot.result.attachmentKeys).toEqual(expect.arrayContaining(['id', 'itemId', 'createdAt', 'size', 'metadata', 'bytes']));
    expect(await command(page, 'durable-activation')).toMatchObject({ ok: true, result: { encryptedMode: true, collectionCount: 1, activation: { id: 'activation', state: 'encrypted', formatVersion: 2 } } });
    expect(await command(page, 'transaction-failure')).toMatchObject({ ok: true, result: { failed: true, plaintext: 3, encrypted: 1, activation: { id: 'activation', state: 'migrating' } } });
    expect(await command(page, 'migrate')).toMatchObject({ ok: true, result: { state: 'complete' } });
    expect(await command(page, 'quota-failure')).toMatchObject({ ok: true, result: { failed: true, plaintext: 3, encrypted: 1, activation: { id: 'activation', state: 'migrating' } } });
    expect(await command(page, 'migrate')).toMatchObject({ ok: true, result: { state: 'complete' } });
    expect(await command(page, 'lease-and-concurrency')).toMatchObject({ ok: true, result: { expiredLease: 'complete', concurrent: expect.arrayContaining(['fulfilled']), plaintext: 0, encrypted: 3 } });
    expect(await command(page, 'blocked-during-migration')).toMatchObject({ ok: true, result: { blocked: true } });
    expect(await command(page, 'migrate')).toMatchObject({ ok: true, result: { state: 'complete' } });
    const restored = await command(page, 'write-read');
    expect(restored).toMatchObject({ ok: true, result: { attachment: { filename: 'new.bin', mimeType: 'application/octet-stream', bytes: [1, 2, 3, 4, 5] }, plaintext: 0 } });
    expect(await command(page, 'pending')).toMatchObject({ ok: true, result: { restored: { type: 'text', content: 'Synthetic pending capture' }, fields: ['id', 'payload', 'updatedAt'], plaintextKeyAbsent: true } });
    expect(await command(page, 'legacy-pending')).toMatchObject({ ok: true, result: { restored: { type: 'text', content: 'Synthetic legacy pending' }, legacyRemoved: true, encryptedPresent: true } });
    expect(await command(page, 'tamper')).toMatchObject({ ok: true, result: { rejected: true, code: 'AUTHENTICATION_FAILED' } });
    expect(await command(page, 'missing-key')).toMatchObject({ ok: true, result: { rejected: true, code: 'KEY_MISSING' } });
    await page.close();
  } finally {
    await context.close();
  }
});
