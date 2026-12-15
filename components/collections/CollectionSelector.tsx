import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Copy, FolderOpen, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { cn, Button, Input } from '../ui/primitives';
import { formatBytes } from '../../utils';
import type { CollectionWithStats } from '@/types';

interface Props {
  collections: CollectionWithStats[];
  selectedCollectionId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => Promise<void> | void;
  onDuplicate: (id: string) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  loading?: boolean;
}

export function CollectionSelector({ collections, selectedCollectionId, onSelect, onCreate, onRename, onDuplicate, onDelete, loading }: Props) {
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = collections.find((c) => c.id === selectedCollectionId) ?? null;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return collections;
    return collections.filter((c) => c.name.toLowerCase().includes(q));
  }, [collections, query]);

  useEffect(() => {
    if (!open && !menuOpen) return;
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) { setOpen(false); setMenuOpen(false); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setMenuOpen(false); setRenaming(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, menuOpen]);

  useEffect(() => { if (!open) setQuery(''); }, [open]);
  useEffect(() => { if (selected) setRenameValue(selected.name); }, [selected?.id, selected?.name]);

  const submitRename = async () => {
    if (!selected) return;
    const name = renameValue.trim();
    if (!name || name === selected.name) { setRenaming(false); setRenameValue(selected.name); return; }
    await onRename(selected.id, name);
    setRenaming(false);
  };

  return (
    <div ref={rootRef} className="space-y-2" data-collection-selector>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <button
            type="button"
            onClick={() => { setOpen((v) => !v); setMenuOpen(false); }}
            className={cn('flex h-10 w-full items-center gap-2 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-left text-[13px] hover:bg-[var(--color-surface-elevated)]', open && 'ring-2 ring-[var(--color-accent)] ring-offset-1 ring-offset-[var(--color-bg)]')}
            aria-haspopup="listbox"
            aria-expanded={open}
            disabled={loading}
          >
            <FolderOpen size={15} className="shrink-0 text-[var(--color-text-secondary)]" />
            <span className="min-w-0 flex-1 truncate font-medium text-[var(--color-text)]">{selected?.name || 'Select collection'}</span>
            <ChevronDown size={14} className={cn('shrink-0 text-[var(--color-text-secondary)] transition-transform', open && 'rotate-180')} />
          </button>

          {open && (
            <div className="absolute left-0 top-[calc(100%+6px)] z-40 w-full min-w-[260px] rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-lg)] animate-slide-in-from-top">
              <div className="border-b border-[var(--color-border)] p-2">
                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search collections..." className="h-9 pl-9" autoFocus aria-label="Search collections" />
                </div>
              </div>
              <div className="max-h-[260px] overflow-y-auto p-1.5 scrollbar-thin">
                {filtered.length === 0 ? (
                  <div className="px-3 py-6 text-center">
                    <div className="text-[13px] font-medium text-[var(--color-text)]">{collections.length === 0 ? 'No collections yet' : 'No matches'}</div>
                    <div className="mt-1 text-[12px] text-[var(--color-text-secondary)]">{collections.length === 0 ? 'Create one to get started.' : 'Try a different search.'}</div>
                  </div>
                ) : filtered.map((c) => (
                  <button key={c.id} type="button" onClick={() => { onSelect(c.id); setOpen(false); }} className={cn('flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-left hover:bg-[var(--color-surface-elevated)]', c.id === selectedCollectionId && 'bg-[var(--color-accent-soft)]')}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-[var(--color-text)]">{c.name}</span>
                      <span className="block text-[11px] text-[var(--color-text-secondary)]">{c.itemCount} items · {formatBytes(c.totalBytes)}</span>
                    </span>
                    {c.id === selectedCollectionId && <span className="text-[11px] font-medium text-[var(--color-accent)]">Active</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <Button type="button" variant="secondary" size="icon" onClick={() => { setMenuOpen(false); onCreate(); }} aria-label="Create collection" title="Create collection">
          <Plus size={16} />
        </Button>

        <div className="relative">
          <Button type="button" variant="outline" size="icon" onClick={() => { setMenuOpen((v) => !v); setOpen(false); }} aria-label="Collection options" title="Collection options" disabled={!selected}>
            <MoreHorizontal size={16} />
          </Button>
          {menuOpen && selected && (
            <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-44 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-lg)] animate-slide-in-from-top">
              <button className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-[13px] hover:bg-[var(--color-surface-elevated)]" onClick={() => { setRenaming(true); setMenuOpen(false); }}><Pencil size={14} />Rename</button>
              <button className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-[13px] hover:bg-[var(--color-surface-elevated)]" onClick={async () => { setMenuOpen(false); await onDuplicate(selected.id); }}><Copy size={14} />Duplicate</button>
              <div className="my-1 h-px bg-[var(--color-border)]" />
              <button className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-[13px] text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]" onClick={async () => { setMenuOpen(false); await onDelete(selected.id); }}><Trash2 size={14} />Delete</button>
            </div>
          )}
        </div>
      </div>

      {renaming && selected && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-2">
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitRename(); if (e.key === 'Escape') { setRenaming(false); setRenameValue(selected.name); } }} className="h-9" aria-label="Rename collection" />
          <Button size="sm" variant="secondary" onClick={() => { setRenaming(false); setRenameValue(selected.name); }}>Cancel</Button>
          <Button size="sm" onClick={() => void submitRename()}>Save</Button>
        </div>
      )}

      {selected && !renaming && (
        <div className="px-0.5 text-[11px] text-[var(--color-text-secondary)]">
          {selected.itemCount} items · {selected.attachmentCount} attachments · {formatBytes(selected.totalBytes)}
        </div>
      )}
    </div>
  );
}
