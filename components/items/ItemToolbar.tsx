import { Trash2, CheckCheck, XSquare } from 'lucide-react';
import { Button } from '../ui/primitives';

interface ItemToolbarProps {
  totalItems: number;
  selectedCount: number;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onDeleteAll: () => void;
  showActions: boolean;
}

export function ItemToolbar({ totalItems, selectedCount, onSelectAll, onDeselectAll, onDeleteAll, showActions }: ItemToolbarProps) {
  if (!showActions) return null;
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" className="h-8 px-2 text-[12px]" onClick={onSelectAll} disabled={totalItems === 0} aria-label="Select all" title="Select all">
        <CheckCheck size={13} /><span className="hidden sm:inline">Select all</span>
      </Button>
      <Button variant="ghost" size="sm" className="h-8 px-2 text-[12px]" onClick={onDeselectAll} disabled={selectedCount === 0} aria-label="Deselect all" title="Deselect all">
        <XSquare size={13} /><span className="hidden sm:inline">Deselect all</span>
      </Button>
      <Button variant="ghost" size="sm" className="h-8 px-2 text-[12px] text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]" onClick={onDeleteAll} disabled={totalItems === 0} aria-label="Delete all" title="Delete all">
        <Trash2 size={13} /><span className="hidden sm:inline">Delete all</span>
      </Button>
    </div>
  );
}
