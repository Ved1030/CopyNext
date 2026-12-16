import { isSafeRemoteUrl } from '@/utils';

const MAX_URL_LENGTH = 8192;
const MAX_DATA_URL_LENGTH = 28 * 1024 * 1024;
const MAX_TEXT_LENGTH = 1_000_000;
const MAX_FILENAME_LENGTH = 255;
const MAX_MIME_LENGTH = 128;
const MAX_ATTACHMENTS = 32;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const MAX_TRANSFER_BYTES = 50 * 1024 * 1024;

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null;
}

function boundedString(value: unknown, max: number, nonEmpty = false): value is string {
  return typeof value === 'string' && value.length <= max && (!nonEmpty || value.length > 0);
}

function validAssetUrl(value: unknown): value is string {
  if (!boundedString(value, MAX_DATA_URL_LENGTH, true) || !isSafeRemoteUrl(value)) return false;
  return value.startsWith('data:') || value.length <= MAX_URL_LENGTH;
}

function validBase64(value: unknown, maxDecodedBytes = MAX_ATTACHMENT_BYTES): value is string {
  if (!boundedString(value, Math.ceil(maxDecodedBytes / 3) * 4 + 4, true) || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 === 1) return false;
  return Math.floor(value.length * 3 / 4) <= maxDecodedBytes;
}

function validAttachment(value: unknown): boolean {
  const item = record(value);
  if (!item || !boundedString(item.filename, MAX_FILENAME_LENGTH, true) || !boundedString(item.mimeType, MAX_MIME_LENGTH, true) || !validBase64(item.dataBase64)) return false;
  if (item.attachmentId !== undefined && !boundedString(item.attachmentId, 256, true)) return false;
  return true;
}

export function validateContentMessage(value: unknown): { ok: true } | { ok: false; error: string } {
  const message = record(value);
  if (!message || typeof message.type !== 'string') return { ok: false, error: 'Invalid ClipRelay message.' };
  const type = message.type;
  const payload = record(message.payload);
  if (['PING', 'GET_PLATFORM_INFO', 'GET_TRANSFER_DIAGNOSTICS', 'CAPTURE_SELECTION', 'CAPTURE_PROMPT', 'START_MANUAL_DESTINATION_SELECTION', 'CANCEL_MANUAL_DESTINATION_SELECTION'].includes(type)) return { ok: true };
  if (type === 'CAPTURE_IMAGE' || type === 'CAPTURE_FILE' || type === 'FETCH_ASSET_BYTES') {
    if (!payload || !validAssetUrl(payload.url)) return { ok: false, error: 'Invalid asset URL.' };
    if (type === 'CAPTURE_FILE' && payload.filename !== undefined && !boundedString(payload.filename, MAX_FILENAME_LENGTH)) return { ok: false, error: 'Invalid asset filename.' };
    return { ok: true };
  }
  if (type === 'TRANSFER_TO_PAGE') {
    if (!payload || !boundedString(payload.operationId, 256, true) || !boundedString(payload.text, MAX_TEXT_LENGTH) || !['append', 'replace'].includes(String(payload.mode)) || !Array.isArray(payload.attachments) || payload.attachments.length > MAX_ATTACHMENTS || (payload.expectedUrl !== undefined && !validAssetUrl(payload.expectedUrl))) return { ok: false, error: 'Invalid transfer payload.' };
    if (payload.expiresAt !== undefined && (typeof payload.expiresAt !== 'number' || !Number.isFinite(payload.expiresAt))) return { ok: false, error: 'Invalid transfer expiry.' };
    const attachments = payload.attachments as unknown[];
    const totalBytes = attachments.reduce<number>((sum, attachment) => {
      const item = record(attachment);
      return sum + (typeof item?.dataBase64 === 'string' ? Math.floor(item.dataBase64.length * 3 / 4) : 0);
    }, 0);
    if (totalBytes > MAX_TRANSFER_BYTES || !attachments.every(validAttachment)) return { ok: false, error: 'Invalid attachment payload.' };
    return { ok: true };
  }
  return { ok: false, error: 'Unknown ClipRelay message.' };
}

export function isExtensionSender(sender: { id?: string } | undefined, runtimeId: string): boolean {
  return !!sender?.id && sender.id === runtimeId;
}

export function isExtensionPageSender(sender: { id?: string; url?: string } | undefined, runtimeId: string, extensionPrefix: string): boolean {
  return isExtensionSender(sender, runtimeId) && typeof sender?.url === 'string' && sender.url.startsWith(extensionPrefix);
}
