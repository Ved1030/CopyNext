import { useEffect, useRef, useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import { Button, Input } from '../ui/primitives';

interface CollectionCreateDialogProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export function CollectionCreateDialog({ open, onClose, onCreate }: CollectionCreateDialogProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setError(null);
    setSubmitting(false);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape' && !submitting) onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => { window.clearTimeout(t); document.removeEventListener('keydown', onKeyDown); };
  }, [open, onClose, submitting]);

  if (!open) return null;

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError('Collection name is required.'); return; }
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreate(trimmed);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create collection.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Create collection">
      <button className="absolute inset-0 bg-black/35" aria-label="Close dialog" onClick={() => !submitting && onClose()} />
      <div className="relative w-full max-w-[420px] rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-lg)] animate-scale-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
              <FolderPlus size={16} />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--color-text)]">Create collection</h2>
              <p className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">Organize your saved content.</p>
            </div>
          </div>
          <button onClick={() => !submitting && onClose()} className="rounded-[8px] p-1.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-text)]" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="px-4 py-4">
          <label className="mb-1.5 block text-[12px] font-medium text-[var(--color-text)]" htmlFor="new-collection-name">Collection name</label>
          <Input
            ref={inputRef}
            id="new-collection-name"
            value={name}
            onChange={(e) => { setName(e.target.value); if (error) setError(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }}
            placeholder="e.g. Research"
            disabled={submitting}
            className="h-10"
            maxLength={80}
          />
          {error && <p className="mt-2 text-[12px] text-[var(--color-danger)]">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[var(--color-border)] px-4 py-3">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button size="sm" onClick={() => void submit()} loading={submitting} disabled={submitting}>{submitting ? 'Creating...' : 'Create'}</Button>
        </div>
      </div>
    </div>
  );
}
