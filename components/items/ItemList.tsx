import { CheckSquare, Square, Trash2 } from 'lucide-react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';

interface ItemToolbarProps {
  totalItems: number;
  selectedCount: number;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onDeleteAll: () => void;
  showActions: boolean;
}

export function ItemToolbar({
  totalItems,
  selectedCount,
  onSelectAll,
  onDeselectAll,
  onDeleteAll,
  showActions,
}: ItemToolbarProps) {
  if (!showActions) return null;

  return (
    <div className="flex items-center gap-1 flex-wrap">
      <Button
        variant="ghost"
        size="sm"
        onClick={onSelectAll}
        disabled={totalItems === 0}
        aria-label="Select all"
        title="Select all"
      >
        <CheckSquare size={12} />Select all
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onDeselectAll}
        disabled={selectedCount === 0}
        aria-label="Deselect all"
        title="Deselect all"
      >
        <Square size={12} />Deselect all
      </Button>
      <Button
        variant="danger"
        size="sm"
        onClick={onDeleteAll}
        disabled={totalItems === 0}
        aria-label="Delete all"
        title="Delete all"
      >
        <Trash2 size={12} />Delete all
      </Button>
    </div>
  );
}

interface ItemListProps {
  items: Array<{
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
    }>;
  }>;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  onCopy: (content: string) => void;
  onDelete: (id: string) => void;
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  loading?: boolean;
  emptyMessage?: string;
  className?: string;
}

export function ItemList({
  items,
  selectedIds,
  onToggle,
  onCopy,
  onDelete,
  onMoveUp,
  onMoveDown,
  loading,
  emptyMessage,
  className,
}: ItemListProps) {
  if (loading) {
    return (
      <div className="text-xs text-[var(--color-text-secondary)] py-2">
        Loading items…
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className={cn('py-6 text-center text-[var(--color-text-secondary)]', className)}>
        <FileText size={18} className="mx-auto mb-1.5" aria-hidden="true" />
        <div className="text-sm font-medium text-[var(--color-text)]">
          {emptyMessage || 'This collection is empty'}
        </div>
        <div className="text-xs mt-0.5">
          Save a selection, paste content, upload files, or take a screenshot.
        </div>
      </div>
    );
  }

  return (
    <div className={cn('space-y-2 overflow-auto pr-1 scrollbar-thin flex-1 min-h-0', className)}>
      {items.map((item) => (
        <ItemCard
          key={item.id}
          item={item}
          selected={selectedIds.has(item.id)}
          showSelect={true}
          onToggle={() => onToggle(item.id)}
          onCopy={() => onCopy(item.content)}
          onDelete={() => onDelete(item.id)}
          onMoveUp={() => onMoveUp(item.id)}
          onMoveDown={() => onMoveDown(item.id)}
        />
      ))}
    </div>
  );
}

// Need to import ItemCard
import { ItemCard } from './ItemCard';
import { FileText } from 'lucide-react';