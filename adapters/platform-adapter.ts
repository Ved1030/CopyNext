import type { ConversationCaptureResult, PlatformId, TransferResult } from '@/types';
import type { ExtractedConversationMessage } from '@/types';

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
  attachFiles(files: File[]): Promise<{ ok: boolean; attached: string[]; failed: Array<{ name: string; error: string }>; attempts?: Array<{ name: string; status: 'attempted' | 'verified' | 'pending' | 'failed'; error?: string }>; preserved?: number; error?: string }>;
  extractConversation?(): ConversationCaptureResult;
}

export function makeTransferResult(platform: PlatformId, partial: Partial<TransferResult>): TransferResult {
  return { ok: false, platform, textInserted: false, attachments: [], warnings: [], ...partial };
}
