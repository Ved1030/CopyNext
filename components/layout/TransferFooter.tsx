import { Copy } from 'lucide-react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';

interface TransferFooterProps {
  selectedCount: number;
  platformLabel: string;
  mode: 'append' | 'replace';
  onModeChange: (mode: 'append' | 'replace') => void;
  isTransferring: boolean;
  canTransfer: boolean;
  isRestricted: boolean;
  noDestination: boolean;
  manualDestMode: boolean;
  manualDestError: string | null;
  onTransfer: () => void;
  onCopySelectedText: () => void;
  onManualDestSelect: () => void;
  onCancelManualDest: () => void;
  transferResult?: string | null;
}

export function TransferFooter({
  selectedCount,
  platformLabel,
  mode,
  onModeChange,
  isTransferring,
  canTransfer,
  isRestricted,
  noDestination,
  manualDestMode,
  manualDestError,
  onTransfer,
  onCopySelectedText,
  onManualDestSelect,
  onCancelManualDest,
  transferResult,
}: TransferFooterProps) {
  if (selectedCount === 0) return null;

  return (
    <footer className={cn(
      'border-t border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 sticky bottom-0 z-10 flex-shrink-0',
    )}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--color-text-secondary)]">
              {selectedCount} item{selectedCount === 1 ? '' : 's'} selected
            </span>
            <span className="text-[var(--color-text-secondary)]">Only checked items transfer</span>
          </div>
          <div className="flex items-center gap-1">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="transfer-mode"
                checked={mode === 'append'}
                onChange={() => onModeChange('append')}
                className="text-[var(--color-accent)]"
              />
              Append
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="transfer-mode"
                checked={mode === 'replace'}
                onChange={() => onModeChange('replace')}
                className="text-[var(--color-accent)]"
              />
              Replace
            </label>
          </div>
        </div>

        <Button
          className="w-full"
          onClick={onTransfer}
          disabled={isTransferring || !canTransfer || isRestricted}
        >
          {isTransferring
            ? 'Transferring…'
            : `Transfer ${selectedCount} item${selectedCount === 1 ? '' : 's'} to ${platformLabel}`}
        </Button>

        {isRestricted && (
          <div className="text-xs text-[var(--color-text-secondary)] text-center">
            Direct transfer unavailable on this browser page.
          </div>
        )}

        {noDestination && (
          <div className="space-y-2">
            <div className="text-xs text-[var(--color-text-secondary)] text-center">
              No supported editor or file input detected automatically.
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={onManualDestSelect}
              disabled={manualDestMode || isTransferring}
            >
              {manualDestMode ? 'Cancel selection' : 'Choose destination field'}
            </Button>
            {manualDestError && (
              <div className="text-xs text-[var(--color-danger)] text-center">
                {manualDestError}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <Button
            variant="secondary"
            size="sm"
            disabled={selectedCount === 0}
            onClick={onCopySelectedText}
          >
            <Copy size={12} />Copy selected text
          </Button>
          {transferResult && (
            <div className="text-xs text-[var(--color-text-secondary)] text-center flex-1">
              {transferResult}
            </div>
          )}
        </div>

        <div className="text-[10px] text-[var(--color-text-secondary)] text-center">
          Local-first. No cloud sync. Transfer shares selected content with the destination. Files may upload immediately; you submit prompts manually.
        </div>
      </div>
    </footer>
  );
}