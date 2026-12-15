export type PlatformId = 'chatgpt' | 'claude' | 'gemini' | 'deepseek' | 'google' | 'lovable' | 'generic';

export type ItemType =
  | 'text'
  | 'markdown'
  | 'code'
  | 'prompt'
  | 'response'
  | 'conversation'
  | 'image'
  | 'screenshot'
  | 'file'
  | 'link'
  | 'note';

export type MessageRole = 'user' | 'assistant' | 'system' | 'unknown';

export interface Collection {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}
export interface CollectionItem {
  id: string;
  collectionId: string;
  type: ItemType;
  content: string; // text/markdown/url/serialized metadata; binary lives in attachments
  role?: MessageRole;
  sourcePlatform?: PlatformId | string;
  sourceUrl?: string;
  sourceTitle?: string;
  sourceMessageId?: string;
  position: number;
  createdAt: number;
  updatedAt: number;
}
export interface Attachment {
  id: string;
  itemId: string;
  filename: string;
  mimeType: string;
  size: number;
  blob: Blob;
  createdAt: number;
  checksum?: string;
  width?: number;
  height?: number;
}

export type AttachmentMetadata = Omit<Attachment, 'blob'>;

export interface CollectionWithStats extends Collection {
  itemCount: number;
  attachmentCount: number;
  totalBytes: number;
}

export interface ItemWithAttachments extends CollectionItem {
  attachments: AttachmentMetadata[];
}

export interface CaptureAttachmentPayload {
  filename: string;
  mimeType: string;
  dataBase64: string;
  size: number;
  checksum?: string;
  sourceUrl?: string;
  originalUrl?: string;
  status?: 'captured' | 'unavailable';
  note?: string;
}

export interface CapturePayload {
  type: ItemType;
  content: string;
  role?: MessageRole;
  sourcePlatform?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  sourceMessageId?: string;
  attachments?: CaptureAttachmentPayload[];
}

export interface ExtractedConversationAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sourceUrl?: string;
  originalUrl?: string;
  kind: 'image' | 'file' | 'link';
  status: 'available' | 'unavailable';
  note?: string;
}

export interface ExtractedConversationMessage {
  id: string;
  role: MessageRole;
  content: string;
  markdown: string;
  sourcePlatform: PlatformId;
  sourceUrl: string;
  position: number;
  attachments: ExtractedConversationAttachment[];
  warnings?: string[];
}

export interface ConversationCaptureResult {
  ok: boolean;
  platform: PlatformId;
  sourceUrl: string;
  title?: string;
  messages: ExtractedConversationMessage[];
  warnings: string[];
  partial: boolean;
  error?: string;
}

export type TransferMode = 'original' | 'formatted' | 'markdown' | 'selected' | 'all';
export type InsertMode = 'append' | 'replace';

export interface TransferFormatOptions {
  includeSourceTitle: boolean;
  includeSourceUrl: boolean;
  includeMessageRoles: boolean;
  includeAttachmentDescriptions: boolean;
  customContextInstruction: string;
}

export interface TransferTargetInfo {
  platform: PlatformId;
  label: string;
  canInsertText: boolean;
  canAttachFiles: boolean;
  url?: string;
}

export interface TransferItemResult {
  status?: 'attempted' | 'verified' | 'pending' | 'failed';
  itemId: string;
  ok: boolean;
  message: string;
}

export interface TransferResult {
  ok: boolean;
  operationId?: string;
  platform: PlatformId;
  textInserted: boolean;
  attachments: TransferItemResult[];
  warnings: string[];
  error?: string;
}
