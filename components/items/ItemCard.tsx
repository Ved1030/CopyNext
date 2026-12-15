import { useEffect, useState } from 'react';
import { Image as ImageIcon, FileText, FileUp, ChevronUp, ChevronDown, Copy, Trash2, Download, StickyNote, Camera } from 'lucide-react';
import { cn, Button } from '../ui/primitives';
import { getAttachment } from '../../database/attachment.repository';
import { formatBytes } from '../../utils';

interface ItemWithAttachments {
  id: string; type: string; content: string; role?: string; sourcePlatform?: string; sourceUrl?: string;
  attachments: Array<{ id: string; filename: string; mimeType: string; size: number; width?: number; height?: number; }>;
}
interface ItemCardProps { item: ItemWithAttachments; selected: boolean; showSelect: boolean; onToggle: () => void; onCopy: () => void; onDelete: () => void; onMoveUp: () => void; onMoveDown: () => void; }

export function ItemCard({ item, selected, showSelect, onToggle, onCopy, onDelete, onMoveUp, onMoveDown }: ItemCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const firstAttachment = item.attachments[0];
  useEffect(() => {
    if (!firstAttachment?.mimeType.startsWith('image/')) { setPreviewUrl(null); return; }
    let url: string | null = null;
    void getAttachment(firstAttachment.id).then((att) => { if (att) { url = URL.createObjectURL(att.blob); setPreviewUrl(url); } });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [firstAttachment?.id, firstAttachment?.mimeType]);

  const icon = item.type === 'image' ? <ImageIcon size={14} /> : item.type === 'screenshot' ? <Camera size={14} /> : item.type === 'note' ? <StickyNote size={14} /> : item.type === 'file' ? <FileUp size={14} /> : <FileText size={14} />;
  const meta = [item.sourcePlatform || (item.sourceUrl ? (() => { try { return new URL(item.sourceUrl).hostname; } catch { return undefined; } })() : undefined), item.attachments[0]?.size ? formatBytes(item.attachments.reduce((s, a) => s + (a.size || 0), 0)) : undefined].filter(Boolean);
  const preview = item.content || item.attachments[0]?.filename || '(Empty item)';

  return (
    <div className={cn('group rounded-[10px] border bg-[var(--color-surface)] transition-colors', selected && showSelect ? 'border-[var(--color-accent-border)] bg-[var(--color-accent-soft)]/40' : 'border-[var(--color-border)] hover:border-[var(--color-border-strong)]')}>
      <div className="flex items-start gap-2.5 p-3">
        {showSelect && <input type="checkbox" checked={selected} onChange={onToggle} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-accent)]" aria-label="Select item" />}
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)]">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className={cn('break-words text-[13px] leading-5 text-[var(--color-text)]', expanded ? 'whitespace-pre-wrap' : 'line-clamp-2')}>{preview}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--color-text-secondary)]">
                <span className="capitalize">{item.type}</span>
                {meta.map((m, i) => <span key={i} className="min-w-0 truncate before:mr-2 before:content-['·'] first:before:hidden">{m}</span>)}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <Button variant="ghost" size="icon" className="h-7 w-7" title="Move up" onClick={onMoveUp} aria-label="Move up"><ChevronUp size={14} /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" title="Move down" onClick={onMoveDown} aria-label="Move down"><ChevronDown size={14} /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" title="Copy" onClick={onCopy} aria-label="Copy"><Copy size={14} /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]" title="Delete" onClick={onDelete} aria-label="Delete"><Trash2 size={14} /></Button>
            </div>
          </div>
          {previewUrl && item.type !== 'file' && <div className="mt-2 overflow-hidden rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-elevated)]"><img src={previewUrl} alt="" className="max-h-36 w-full object-contain" loading="lazy" /></div>}
          {item.attachments.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.attachments.map((a) => <AttachmentChip key={a.id} attachment={a} previewUrl={a.id === firstAttachment?.id ? previewUrl : null} />)}
            </div>
          )}
          {item.sourceUrl && <div className="mt-2 truncate text-[10px] text-[var(--color-text-secondary)]" title={item.sourceUrl}>{item.sourceUrl}</div>}
          {item.content && item.content.length > 140 && <button className="mt-1 text-[11px] font-medium text-[var(--color-accent)] hover:underline" onClick={() => setExpanded((v) => !v)}>{expanded ? 'Show less' : 'Show more'}</button>}
        </div>
      </div>
    </div>
  );
}

function AttachmentChip({ attachment, previewUrl }: { attachment: { id: string; filename: string; mimeType: string; size: number }; previewUrl: string | null; }) {
  const onDownload = async () => {
    const att = await getAttachment(attachment.id); if (!att) return;
    const url = URL.createObjectURL(att.blob); const a = document.createElement('a'); a.href = url; a.download = att.filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };
  const Icon = attachment.mimeType.startsWith('image/') ? ImageIcon : attachment.mimeType === 'application/pdf' ? FileText : FileUp;
  return (
    <button onClick={onDownload} className="inline-flex max-w-full items-center gap-1.5 rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-2 py-1 text-[10px] text-[var(--color-text)] hover:bg-[var(--color-bg)]" title={`Download ${attachment.filename}`} aria-label={`Download ${attachment.filename}`}>
      {previewUrl ? <img src={previewUrl} alt="" className="h-5 w-5 rounded object-cover" /> : <Icon size={11} className="shrink-0 text-[var(--color-text-secondary)]" />}
      <span className="min-w-0 max-w-[180px] truncate">{attachment.filename}</span>
      <span className="shrink-0 text-[var(--color-text-secondary)]">{formatBytes(attachment.size)}</span>
      <Download size={10} className="shrink-0 text-[var(--color-text-secondary)]" />
    </button>
  );
}
