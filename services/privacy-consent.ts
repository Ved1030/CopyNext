import { browser } from 'wxt/browser';
import type { PrivacyConsentDecision, PrivacyConsentState } from '@/types/privacy-consent';

export const PRIVACY_CONSENT_KEY = 'cliprelay_privacy_consent';
export const PRIVACY_CONSENT_VERSION = 1;
export const PRIVACY_CONSENT_REQUIRED_MESSAGE = 'Privacy consent is required before ClipRelay can access webpage content, clipboard data, files, screenshots, or destination editors.';

function isConsentState(value: unknown): value is PrivacyConsentState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<PrivacyConsentState>;
  return Number.isInteger(state.version)
    && (state.decision === 'accepted' || state.decision === 'declined')
    && typeof state.decidedAt === 'number'
    && Number.isFinite(state.decidedAt);
}

export async function getPrivacyConsent(): Promise<PrivacyConsentState | null> {
  try {
    const values = await browser.storage.local.get(PRIVACY_CONSENT_KEY);
    const state = values[PRIVACY_CONSENT_KEY];
    return isConsentState(state) ? state : null;
  } catch {
    return null;
  }
}

export function hasCurrentPrivacyConsent(state: PrivacyConsentState | null): boolean {
  return state?.decision === 'accepted' && state.version === PRIVACY_CONSENT_VERSION;
}

export async function hasPrivacyConsent(): Promise<boolean> {
  return hasCurrentPrivacyConsent(await getPrivacyConsent());
}

export async function setPrivacyConsent(decision: PrivacyConsentDecision): Promise<PrivacyConsentState> {
  const state: PrivacyConsentState = { version: PRIVACY_CONSENT_VERSION, decision, decidedAt: Date.now() };
  await browser.storage.local.set({ [PRIVACY_CONSENT_KEY]: state });
  return state;
}

export function privacyConsentRequired(): Error {
  return new Error(PRIVACY_CONSENT_REQUIRED_MESSAGE);
}

export async function assertPrivacyConsent(): Promise<void> {
  if (!await hasPrivacyConsent()) throw privacyConsentRequired();
}
