export type PrivacyConsentDecision = 'accepted' | 'declined';

export type PrivacyConsentState = {
  version: number;
  decision: PrivacyConsentDecision;
  decidedAt: number;
};
