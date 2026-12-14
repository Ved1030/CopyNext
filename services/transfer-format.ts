import type { CollectionItem, TransferFormatOptions } from '@/types';

type AttMeta = { filename: string; mimeType?: string; size?: number };

export const defaultTransferFormatOptions: TransferFormatOptions = {
  includeSourceTitle: false,
  includeSourceUrl: false,
  includeMessageRoles: false,
  includeAttachmentDescriptions: false,
  customContextInstruction: '',
};

export function hasMeaningfulText(content: string | undefined | null): boolean {
  return !!content && content.trim().length > 0;
}

function isDisplayOnlyAttachmentLabel(item: Pick<CollectionItem, 'type' | 'content'>, body: string, attachments: AttMeta[]): boolean {
  if (!body || !attachments.length || !['image', 'file', 'screenshot'].includes(item.type)) return false;
  if (attachments.some((attachment) => attachment.filename.trim() === body)) return true;
  return item.type === 'screenshot' && /^visible tab screenshot$/i.test(body);
}

export function formatTransferText(
  items: Array<Pick<CollectionItem, 'id' | 'content' | 'role' | 'sourceTitle' | 'sourceUrl' | 'type'>>,
  attachmentsByItem: Map<string, AttMeta[]>,
  format: 'original' | 'formatted' | 'markdown',
  options: Partial<TransferFormatOptions> = {},
): string {
  const opt: TransferFormatOptions = { ...defaultTransferFormatOptions, ...options };
  const blocks: string[] = [];
  for (const item of items) {
    const atts = attachmentsByItem.get(item.id) ?? [];
    const rawBody = item.content || '';
    const body = isDisplayOnlyAttachmentLabel(item, rawBody.trim(), atts) ? '' : rawBody;
    const isAttachmentOnly = !hasMeaningfulText(body) && atts.length > 0;
    // For attachment-only items, do not inject filename/description noise into prompt text.
    if (isAttachmentOnly) continue;

    const showRole = opt.includeMessageRoles && item.role && item.role !== 'unknown';
    const roleLabel = showRole ? String(item.role).toUpperCase() : null;
    const metaLines: string[] = [];
    if (opt.includeSourceTitle && item.sourceTitle) metaLines.push(`Source: ${item.sourceTitle}`);
    if (opt.includeSourceUrl && item.sourceUrl) metaLines.push(`URL: ${item.sourceUrl}`);
    const attLine = opt.includeAttachmentDescriptions && atts.length
      ? `Attachments: ${atts.map((a) => a.filename).join(', ')}`
      : null;

    if (format === 'original') {
      const piece = [body, attLine].filter(Boolean).join('\n');
      if (piece.trim()) blocks.push(piece);
      continue;
    }

    if (format === 'markdown') {
      const piece = [
        roleLabel ? `### ${roleLabel}` : null,
        ...metaLines,
        body,
        attLine,
      ].filter(Boolean).join('\n\n');
      if (piece.trim()) blocks.push(piece);
      continue;
    }

    const piece = [roleLabel ? `[${roleLabel}]` : null, ...metaLines, body, attLine].filter(Boolean).join('\n');
    if (piece.trim()) blocks.push(piece);
  }

  const joined = blocks.filter((b) => b.trim()).join('\n\n');
  const instruction = opt.customContextInstruction.trim();
  if (instruction && joined) return `${instruction}\n\n${joined}`;
  if (instruction) return instruction;
  return joined;
}
