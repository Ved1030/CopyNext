import type { ConversationCaptureResult, PlatformId, TransferResult } from '@/types';
import type { ExtractedConversationMessage } from '@/types';
import type { AttachmentTransferContext, AttachmentAttempt } from './attachment-engine';

export interface AdapterCapabilities {
  canCaptureConversation: boolean;
  canCaptureSelection: boolean;
  canInsertText: boolean;
  canAttachFiles: boolean;
}

export interface PlatformAdapter {
  id: PlatformId;
  label: string;
  matches(url: string): boolean;
  getCapabilities(): AdapterCapabilities;
  detectEditor(): HTMLElement | null;
  insertText(text: string, mode: 'append' | 'replace'): Promise<{ ok: boolean; error?: string }>;
  attachFiles(files: File[], context?: AttachmentTransferContext): Promise<{ ok: boolean; attached: string[]; attachedIds?: string[]; failed: Array<{ name: string; attachmentId?: string; error: string }>; attempts?: AttachmentAttempt[]; preserved?: number; duplicateCount?: number; error?: string }>;
  extractConversation?(): ConversationCaptureResult;
}

export function makeTransferResult(platform: PlatformId, partial: Partial<TransferResult>): TransferResult {
  return { ok: false, platform, textInserted: false, attachments: [], warnings: [], ...partial };
}
