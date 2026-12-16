import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({ values: {} as Record<string, unknown> }));
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: storage.values[key] })),
        set: vi.fn(async (value: Record<string, unknown>) => Object.assign(storage.values, value)),
      },
    },
  },
}));

import {
  ATTACHMENT_RETENTION_KEY,
  getAttachmentRetentionEnabled,
  setAttachmentRetentionEnabled,
  RETAINED_ATTACHMENT_MAX_BYTES,
  RETAINED_ATTACHMENT_MAX_TOTAL_BYTES,
  RETAINED_ATTACHMENT_MAX_COUNT,
} from '@/services/composer-attachment-retention';

beforeEach(() => { storage.values = {}; });

describe('composer attachment retention settings', () => {
  it('is disabled by default and requires an explicit stored opt-in', async () => {
    expect(await getAttachmentRetentionEnabled()).toBe(false);
    await setAttachmentRetentionEnabled(true);
    expect(storage.values[ATTACHMENT_RETENTION_KEY]).toBe(true);
    expect(await getAttachmentRetentionEnabled()).toBe(true);
  });

  it('uses bounded temporary-retention limits', () => {
    expect(RETAINED_ATTACHMENT_MAX_BYTES).toBe(25 * 1024 * 1024);
    expect(RETAINED_ATTACHMENT_MAX_TOTAL_BYTES).toBe(50 * 1024 * 1024);
    expect(RETAINED_ATTACHMENT_MAX_COUNT).toBe(32);
  });
});
