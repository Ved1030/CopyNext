import { useState } from 'react';
import { Image as ImageIcon, FileText, FileUp, ChevronUp, ChevronDown, Copy, Trash2, Download } from 'lucide-react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';
import { Badge } from '../ui/primitives';
import { getAttachment } from '../../database/attachment.repository';
import { formatBytes } from '../../utils';

interface ItemWithAttachments {
  id: string;
  type: string;
  content: string;
  role?: string;
  sourcePlatform?: string;
  sourceUrl?: string;
  attachments: Array<{
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    width?: number;
    height?: number;
  }>;
}

interface ItemCardProps {
  item: ItemWithAttachments;
  selected: boolean;
  showSelect: boolean;
  onToggle: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

export function ItemCard({ item, selected, showSelect, onToggle, onCopy, onDelete, onMoveUp, onMoveDown }: ItemCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const firstAttachment = item.attachments[0];

  useEffect(() => {
    if (!firstAttachment?.mimeType.startsWith('image/')) return;
    let url: string | null = null;
    void getAttachment(firstAttachment.id).then((att) => {
      if (att) { url = URL.createObjectURL(att.blob); setPreviewUrl(url); }
    });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [firstAttachment?.id, firstAttachment?.mimeType]);

  const typeIcon = () => {
    switch (item.type) {
      case 'image': case 'screenshot': return <ImageIcon size={13} className="text-[var(--color-accent)]" />;
      case 'file': return <FileText size={13} className="text-[var(--color-text-secondary)]" />;
      case 'note': return <FileText size={13} className="text-[var(--color-text-secondary)]" />;
      default: return <FileText size={13} className="text-[var(--color-text-secondary)]" />;
    }
  };

  const preview = item.content || (firstAttachment?.filename ?? '');

  return (
    <div className={cn(
      'rounded-[var(--radius-md)] border bg-[var(--color-surface)] transition-colors',
      selected && showSelect
        ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
        : 'border-[var(--color-border)] hover:border-[var(--color-accent)]/30'
    )}>
      <div className="p-2.5">
        <div className="flex items-start gap-2">
          {showSelect && (
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggle}
              className="mt-1 accent-[var(--color-accent)]"
              aria-label="Select item"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              {typeIcon()}
              <Badge
                variant={
                  item.type === 'image' || item.type === 'screenshot' ? 'success' :
                  item.type === 'file' ? 'warning' : 'default'
                }
              >
                {item.type}
              </Badge>
              {item.role && <Badge variant="default">{item.role}</Badge>}
              {item.sourcePlatform && (
                <span className="text-[10px] text-[var(--color-text-secondary)]">{item.sourcePlatform}</span>
              )}
            </div>
            <div className={cn('text-xs whitespace-pre-wrap break-words', expanded ? '' : 'line-clamp-3')}>
              {preview || <span className="text-[var(--color-text-secondary)]">(empty)</span>}
            </div>
            {item.attachments.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.attachments.map((a) => (
                  <AttachmentChip key={a.id} attachment={a} previewUrl={a.id === firstAttachment?.id ? previewUrl : null} />
                ))}
              </div>
            )}
            {item.sourceUrl && (
              <div className="mt-2 text-[10px] text-[var(--color-text-secondary)] truncate">{item.sourceUrl}</div>
            )}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            className="text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Show less' : 'Show more'}
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" title="Move up" onClick={onMoveUp} aria-label="Move up">
              <ChevronUp size={13} />
            </Button>
            <Button variant="ghost" size="icon" title="Move down" onClick={onMoveDown} aria-label="Move down">
              <ChevronDown size={13} />
            </Button>
            <Button variant="ghost" size="icon" title="Copy" onClick={onCopy} aria-label="Copy">
              <Copy size={13} />
            </Button>
            <Button variant="ghost" size="icon" title="Delete" onClick={onDelete} aria-label="Delete">
              <Trash2 size={13} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AttachmentChipProps {
  attachment: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
  };
  previewUrl: string | null;
}

function AttachmentChip({ attachment, previewUrl }: AttachmentChipProps) {
  const onDownload = async () => {
    const att = await getAttachment(attachment.id);
    if (!att) return;
    const url = URL.createObjectURL(att.blob);
    const a = document.createElement('a');
    a.href = url; a.download = att.filename; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const Icon = attachment.mimeType.startsWith('image/') ? ImageIcon : attachment.mimeType === 'application/pdf' ? FileText : FileUp;

  return (
    <button
      onClick={onDownload}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)]',
        'bg-[var(--color-surface-elevated)] px-2 py-1 text-[10px] hover:bg-[var(--color-border)] max-w-full'
      )}
      title="Download attachment"
      aria-label={`Download ${attachment.filename}`}
    >
      {previewUrl && <img src={previewUrl} alt="" className="h-7 w-7 rounded object-cover" />}
      <Icon size={11} className="shrink-0" />
      <span className="truncate max-w-[160px]">{attachment.filename}</span>
      <span className="text-[var(--color-text-secondary)] shrink-0">{formatBytes(attachment.size)}</span>
      <Download size={10} className="shrink-0 text-[var(--color-text-secondary)]" />
    </button>
  );
}