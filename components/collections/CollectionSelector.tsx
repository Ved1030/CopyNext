import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Plus, Search, Trash2, Copy, Pencil, X, ChevronDown } from 'lucide-react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';
import { Input } from '../ui/primitives';
import { Dropdown, DropdownItem, DropdownSection, DropdownSeparator } from '../ui/Dropdown';
import { formatBytes } from '../../utils';

interface CollectionWithStats {
  id: string;
  name: string;
  description?: string;
  itemCount: number;
  attachmentCount: number;
  totalBytes: number;
  createdAt: number;
  updatedAt: number;
}

interface CollectionSelectorProps {
  collections: CollectionWithStats[];
  selectedCollectionId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  loading?: boolean;
  searchValue: string;
  onSearchChange: (value: string) => void;
}

export function CollectionSelector({
  collections,
  selectedCollectionId,
  onSelect,
  onCreate,
  onRename,
  onDuplicate,
  onDelete,
  loading,
  searchValue,
  onSearchChange,
}: CollectionSelectorProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredCollections = collections.filter((c) =>
    c.name.toLowerCase().includes(searchValue.toLowerCase()) ||
    c.description?.toLowerCase().includes(searchValue.toLowerCase())
  );

  const selectedCollection = collections.find((c) => c.id === selectedCollectionId);

  const handleCreateClick = () => {
    setCreating(true);
    setNewCollectionName('');
    setCreateError(null);
    // Close dropdown to show dialog
    setDropdownOpen(false);
  };

  const handleCreateConfirm = async () => {
    const name = newCollectionName.trim();
    if (!name) {
      setCreateError('Collection name cannot be empty');
      return;
    }
    setCreateError(null);
    setCreating(false);
    onCreate(); // This will trigger the parent's create logic
  };

  const handleCreateCancel = () => {
    setCreating(false);
    setNewCollectionName('');
    setCreateError(null);
    setDropdownOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleCreateConfirm();
    if (e.key === 'Escape') handleCreateCancel();
  };

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (triggerRef.current?.contains(e.target as Node)) return;
      setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [dropdownOpen]);

  const trigger = (
    <Button
      ref={triggerRef}
      variant="outline"
      size="sm"
      className={cn('flex-1 justify-start gap-2 text-left min-w-0', dropdownOpen && 'ring-2 ring-[var(--color-accent)]')}
      onClick={() => setDropdownOpen(!dropdownOpen)}
      aria-expanded={dropdownOpen}
      aria-haspopup="listbox"
      disabled={loading}
    >
      <FolderOpen size={13} className="shrink-0" />
      <span className="truncate flex-1">
        {selectedCollection?.name || (collections.length === 0 ? 'No collections' : 'Select collection')}
      </span>
      <ChevronDown size={12} className={cn('shrink-0 transition-transform', dropdownOpen && 'rotate-180')} />
    </Button>
  );

  const dropdownContent = (
    <div className="w-full max-w-xs">
      <div className="p-2 border-b border-[var(--color-border)]">
        <div className="relative mb-2">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)]" aria-hidden="true" />
          <Input
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search collections..."
            className="pl-8"
            aria-label="Search collections"
          />
        </div>
        <div className="flex gap-1">
          <Button variant="secondary" size="sm" onClick={handleCreateClick} disabled={loading}>
            <Plus size={12} />New
          </Button>
        </div>
      </div>

      {creating ? (
        <div className="p-2 space-y-2 border-b border-[var(--color-border)] animate-slide-in-from-top">
          <Input
            ref={inputRef}
            value={newCollectionName}
            onChange={(e) => { setNewCollectionName(e.target.value); setCreateError(null); }}
            onKeyDown={handleKeyDown}
            placeholder="Collection name"
            autoFocus
            aria-label="New collection name"
            className="text-base"
          />
          {createError && <p className="text-xs text-[var(--color-danger)]">{createError}</p>}
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" onClick={handleCreateCancel}>Cancel</Button>
            <Button size="sm" onClick={handleCreateConfirm} disabled={!newCollectionName.trim() || loading}>
              Create
            </Button>
          </div>
        </div>
      ) : (
        <div className="max-h-[300px] overflow-auto">
          {loading ? (
            <div className="text-xs text-[var(--color-text-secondary)] py-3 text-center px-2">Loading collections…</div>
          ) : filteredCollections.length === 0 ? (
            <div className="py-4 text-center px-2">
              <FolderOpen size={18} className="mx-auto mb-1 text-[var(--color-text-secondary)]" aria-hidden="true" />
              <div className="text-sm font-medium">
                {collections.length === 0 ? 'No collections yet' : 'No matches'}
              </div>
              <div className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                {collections.length === 0 ? 'Create a collection to start saving content.' : 'Try a different search.'}
              </div>
            </div>
          ) : (
            filteredCollections.map((c) => (
              <div key={c.id} className="relative">
                <button
                  onClick={() => { onSelect(c.id); setDropdownOpen(false); }}
                  className={cn(
                    'w-full text-left rounded-md px-2.5 py-2 transition-colors',
                    c.id === selectedCollectionId ? 'bg-[var(--color-accent-soft)]' : 'hover:bg-[var(--color-surface-elevated)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{c.name}</div>
                      <div className="text-[10px] text-[var(--color-text-secondary)]">
                        {c.itemCount} items · {formatBytes(c.totalBytes)}
                      </div>
                    </div>
                    {c.id === selectedCollectionId && (
                      <span className="text-[var(--color-accent)]">✓</span>
                    )}
                  </div>
                </button>
                <Dropdown
                  trigger={<button className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text)]" aria-label="Collection options"><ChevronDown size={12} /></button>}
                  align="end"
                >
                  <DropdownSection>
                    <DropdownItem icon={<Pencil size={12} />} onClick={() => {
                      setDropdownOpen(false);
                      // Parent handles rename via editing state
                    }}>Rename</DropdownItem>
                    <DropdownItem icon={<Copy size={12} />} onClick={() => { onDuplicate(c.id); setDropdownOpen(false); }}>Duplicate</DropdownItem>
                    <DropdownSeparator />
                    <DropdownItem icon={<Trash2 size={12} />} destructive onClick={() => { onDelete(c.id); setDropdownOpen(false); }}>Delete</DropdownItem>
                  </DropdownSection>
                </Dropdown>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex items-center gap-2" data-collection-selector>
      {trigger}
      {dropdownOpen && dropdownContent}
      {selectedCollection && (
        <div className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)] shrink-0">
          <span>{selectedCollection.itemCount} items</span>
          <span>·</span>
          <span>{formatBytes(selectedCollection.totalBytes)}</span>
        </div>
      )}
    </div>
  );
}