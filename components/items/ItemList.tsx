import { FileText } from 'lucide-react';
import { cn } from '../ui/primitives';
import { ItemCard } from './ItemCard';

interface ItemListProps {
  items: Array<{ id: string; type: string; content: string; role?: string; sourcePlatform?: string; sourceUrl?: string; attachments: Array<{ id: string; filename: string; mimeType: string; size: number; }>; }>;
  selectedIds: Set<string>; onToggle: (id: string) => void; onCopy: (content: string) => void; onDelete: (id: string) => void; onMoveUp: (id: string) => void; onMoveDown: (id: string) => void; loading?: boolean; emptyMessage?: string; className?: string;
}

export function ItemList({ items, selectedIds, onToggle, onCopy, onDelete, onMoveUp, onMoveDown, loading, emptyMessage, className }: ItemListProps) {
  if (loading) return <div className="py-8 text-center text-[12px] text-[var(--color-text-secondary)]">Loading items...</div>;
  if (items.length === 0) return (
    <div className={cn('rounded-[10px] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-8 text-center', className)}>
      <FileText size={18} className="mx-auto mb-2 text-[var(--color-text-secondary)]" aria-hidden="true" />
      <div className="text-[13px] font-medium text-[var(--color-text)]">{emptyMessage || 'No items yet'}</div>
      <div className="mt-1 text-[12px] text-[var(--color-text-secondary)]">Save a selection, screenshot, file, or note.</div>
    </div>
  );
  return (
    <div className={cn('space-y-2', className)}>
      {items.map((item) => (
        <ItemCard key={item.id} item={item} selected={selectedIds.has(item.id)} showSelect={true} onToggle={() => onToggle(item.id)} onCopy={() => onCopy(item.content)} onDelete={() => onDelete(item.id)} onMoveUp={() => onMoveUp(item.id)} onMoveDown={() => onMoveDown(item.id)} />
      ))}
    </div>
  );
}
