export type CryptoErrorCode =
  | 'CRYPTO_UNAVAILABLE'
  | 'KEY_MISSING'
  | 'KEY_INVALID'
  | 'KEY_INITIALIZATION_FAILED'
  | 'KEY_USAGE_LIMIT_REACHED'
  | 'ENVELOPE_INVALID'
  | 'UNSUPPORTED_FORMAT'
  | 'AUTHENTICATION_FAILED'
  | 'RECORD_CONTEXT_MISMATCH'
  | 'STORAGE_FAILURE'
  | 'OPERATION_INTERRUPTED'
  | 'ENCRYPTION_FAILED'
  | 'DECRYPTION_FAILED';

export class CryptoFoundationError extends Error {
  readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'CryptoFoundationError';
    this.code = code;
  }
}

export function cryptoError(code: CryptoErrorCode, message: string, cause?: unknown): CryptoFoundationError {
  return new CryptoFoundationError(code, message, { cause });
}
