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

import { getPrivacyConsent, hasCurrentPrivacyConsent, PRIVACY_CONSENT_VERSION, setPrivacyConsent } from '@/services/privacy-consent';

beforeEach(() => { storage.values = {}; });

describe('privacy consent', () => {
  it('requires the current accepted version', async () => {
    expect(await getPrivacyConsent()).toBeNull();
    const accepted = await setPrivacyConsent('accepted');
    expect(accepted.version).toBe(PRIVACY_CONSENT_VERSION);
    expect(hasCurrentPrivacyConsent(await getPrivacyConsent())).toBe(true);
    storage.values.cliprelay_privacy_consent = { ...accepted, version: accepted.version - 1 };
    expect(hasCurrentPrivacyConsent(await getPrivacyConsent())).toBe(false);
  });

  it('records decline without deleting unrelated local data', async () => {
    storage.values.collection_fixture = { id: 'keep-me' };
    await setPrivacyConsent('declined');
    expect(storage.values.collection_fixture).toEqual({ id: 'keep-me' });
    expect(hasCurrentPrivacyConsent(await getPrivacyConsent())).toBe(false);
  });
});
