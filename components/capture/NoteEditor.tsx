import { FileText, X } from 'lucide-react';
import { useCallback } from 'react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';
import { Textarea } from '../ui/primitives';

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

export function NoteEditor({
  value,
  onChange,
  onSave,
  onCancel,
  onPaste,
  placeholder = 'Add a note or paste content...',
  disabled,
  expanded,
  onToggle,
  rows = 3,
}: NoteEditorProps) {
  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
  }, [onChange]);

  return (
    <div className="space-y-2">
      <Button
        variant="ghost"
        size="sm"
        className={cn('w-full justify-start gap-2 text-left mb-2', !expanded && 'text-[var(--color-text-secondary)]')}
        onClick={onToggle}
        aria-expanded={expanded}
        disabled={disabled}
      >
        <FileText size={13} />
        {expanded ? 'Collapse note' : 'Add a note'}
      </Button>
      {expanded && (
        <div className={cn('space-y-2 animate-slide-in-from-top', disabled && 'opacity-50')}>
          <Textarea
            onPaste={onPaste}
            value={value}
            onChange={handleChange}
            placeholder={placeholder}
            rows={rows}
            aria-label="Quick note"
            disabled={disabled}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={disabled}>
              <X size={12} />Clear
            </Button>
            <Button size="sm" variant="secondary" onClick={onSave} disabled={!value.trim() || disabled}>
              Save note
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}