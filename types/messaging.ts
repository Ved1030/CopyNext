import type { CapturePayload, ConversationCaptureResult, InsertMode, PlatformId, TransferMode, TransferResult } from './models';

import type { PrivacyConsentDecision, PrivacyConsentState } from './privacy-consent';

export type RuntimeMessage =
  | { type: 'PING' }
  | { type: 'ENSURE_CONNECTION'; payload: { tabId: number } }
  | { type: 'GET_ACTIVE_TAB' }
  | { type: 'CAPTURE_SELECTION'; payload?: { collectionId?: string } }
  | { type: 'CAPTURE_PROMPT' }
  | { type: 'CAPTURE_PAGE' }
  | { type: 'CAPTURE_IMAGE'; payload: { url: string } }
  | { type: 'CAPTURE_FILE'; payload: { url: string; filename?: string } }
  | { type: 'FETCH_ASSET_BYTES'; payload: { url: string } }
  | { type: 'CONTEXT_CAPTURE'; payload: CapturePayload & { collectionId?: string } }
  | { type: 'GET_PLATFORM_INFO' }
  | { type: 'GET_TRANSFER_DIAGNOSTICS' }
  | { type: 'TRANSFER_TO_PAGE'; payload: { operationId: string; expectedUrl?: string; expiresAt?: number; text: string; attachments: Array<{ attachmentId?: string; filename: string; mimeType: string; dataBase64: string }>; mode: InsertMode } }
  | { type: 'PICK_COLLECTION_FOR_CAPTURE'; payload: { capture: CapturePayload } }
  | { type: 'OPEN_SIDE_PANEL' }
  | { type: 'START_MANUAL_DESTINATION_SELECTION' }
  | { type: 'CANCEL_MANUAL_DESTINATION_SELECTION' }
  | { type: 'GET_PRIVACY_CONSENT' }
  | { type: 'SET_PRIVACY_CONSENT'; payload: { decision: PrivacyConsentDecision } };

export type RuntimeResponseMap = {
  PING: { ok: true };
  ENSURE_CONNECTION: { ok: boolean; error?: string };
  GET_ACTIVE_TAB: { ok: boolean; tab?: { id: number; url?: string; title?: string; windowId?: number } ; error?: string };
  CAPTURE_SELECTION: { ok: boolean; capture?: CapturePayload; error?: string };
  CAPTURE_PROMPT: { ok: boolean; capture?: CapturePayload; unavailable?: Array<{ filename?: string; reason: string }>; error?: string };
  CAPTURE_PAGE: { ok: boolean; capture?: CapturePayload; error?: string };
  CAPTURE_IMAGE: { ok: boolean; capture?: CapturePayload; error?: string };
  CAPTURE_FILE: { ok: boolean; capture?: CapturePayload; error?: string };
  FETCH_ASSET_BYTES: { ok: boolean; dataBase64?: string; mimeType?: string; size?: number; filename?: string; error?: string };
  CONTEXT_CAPTURE: { ok: boolean; error?: string };
  GET_PLATFORM_INFO: { ok: boolean; platform: PlatformId; label: string; canInsertText: boolean; canAttachFiles: boolean; capabilities?: { richText: boolean; fileInputs: number; attachmentControls: number; dropZones: number; acceptsImages: boolean; acceptsDocuments: boolean; acceptsMultiple: boolean }; canCaptureConversation?: boolean; url?: string; tabId?: number; title?: string; error?: string };
  GET_TRANSFER_DIAGNOSTICS: { ok: boolean; diagnostics?: unknown; error?: string };
  TRANSFER_TO_PAGE: TransferResult;
  PICK_COLLECTION_FOR_CAPTURE: { ok: boolean; error?: string };
  OPEN_SIDE_PANEL: { ok: boolean; error?: string };
  START_MANUAL_DESTINATION_SELECTION: { ok: boolean; error?: string };
  CANCEL_MANUAL_DESTINATION_SELECTION: { ok: boolean };
  GET_PRIVACY_CONSENT: { ok: boolean; state: PrivacyConsentState | null; currentVersion: number; attachmentRetentionEnabled?: boolean; error?: string };
  SET_PRIVACY_CONSENT: { ok: boolean; state?: PrivacyConsentState; error?: string };
};

export type RuntimeMessageType = RuntimeMessage['type'];
export type MessageOf<T extends RuntimeMessageType> = Extract<RuntimeMessage, { type: T }>;
export type ResponseOf<T extends RuntimeMessageType> = RuntimeResponseMap[T];

export function ok<T extends object>(data?: T) { return { ok: true as const, ...(data ?? {}) }; }
export function err(error: string) { return { ok: false as const, error }; }
