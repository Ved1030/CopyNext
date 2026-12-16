import { browser } from 'wxt/browser';
import type { CapturePayload } from '@/types';
import { encryptedClearPendingCapture, encryptedGetPendingCapture, encryptedSetPendingCapture } from './encrypted.repository';
import { resolveEncryptedStorageMode } from './encryption-mode';

const PENDING_CAPTURE_KEY = 'cliprelay_pending_capture';

export async function setPendingCapture(capture: CapturePayload): Promise<void> {
  if (await resolveEncryptedStorageMode()) { await encryptedSetPendingCapture(capture); await browser.storage.local.remove(PENDING_CAPTURE_KEY); return; }
  await browser.storage.local.set({ [PENDING_CAPTURE_KEY]: capture });
}

export async function getPendingCapture(): Promise<CapturePayload | undefined> {
  if (!(await resolveEncryptedStorageMode())) return (await browser.storage.local.get(PENDING_CAPTURE_KEY))[PENDING_CAPTURE_KEY] as CapturePayload | undefined;
  const encrypted = await encryptedGetPendingCapture(); if (encrypted) return encrypted;
  const legacy = (await browser.storage.local.get(PENDING_CAPTURE_KEY))[PENDING_CAPTURE_KEY] as CapturePayload | undefined;
  if (!legacy) return undefined;
  await encryptedSetPendingCapture(legacy);
  const verified = await encryptedGetPendingCapture();
  if (!verified) throw new Error('Encrypted pending capture verification failed.');
  await browser.storage.local.remove(PENDING_CAPTURE_KEY);
  return verified;
}

export async function clearPendingCapture(): Promise<void> {
  if (await resolveEncryptedStorageMode()) await encryptedClearPendingCapture();
  await browser.storage.local.remove(PENDING_CAPTURE_KEY);
}
