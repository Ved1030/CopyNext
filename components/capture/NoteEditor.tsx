import { StickyNote, Trash2, CheckCheck, XSquare } from 'lucide-react';
import { cn, Button, Textarea } from '../ui/primitives';

interface NoteEditorProps {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onPaste?: (event: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  disabled?: boolean;
  expanded: boolean;
  onToggle: () => void;
  rows?: number;
}

export function NoteEditor({ value, onChange, onSave, onCancel, onPaste, placeholder = 'Add a note or paste content...', disabled, expanded, onToggle, rows = 3 }: NoteEditorProps) {
  return (
    <div>
      <button type="button" className={cn('inline-flex items-center gap-2 rounded-[8px] px-1 py-1 text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text)]', disabled && 'pointer-events-none opacity-50')} onClick={onToggle} aria-expanded={expanded} disabled={disabled}>
        <StickyNote size={14} />{expanded ? 'Hide note' : 'Add a note'}
      </button>
      {expanded && (
        <div className="mt-2 space-y-2 animate-slide-in-from-top">
          <Textarea value={value} onChange={(e) => onChange(e.target.value)} onPaste={onPaste} placeholder={placeholder} rows={rows} aria-label="Note" disabled={disabled} className="min-h-[84px] text-[13px]" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={disabled}>Cancel</Button>
            <Button size="sm" variant="secondary" onClick={onSave} disabled={!value.trim() || disabled}>Save note</Button>
          </div>
        </div>
      )}
    </div>
  );
}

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
