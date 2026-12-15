import { Copy } from 'lucide-react';
import { cn, Button } from '../ui/primitives';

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

export function TransferFooter(props: TransferFooterProps) {
  const { selectedCount, platformLabel, mode, onModeChange, isTransferring, canTransfer, isRestricted, noDestination, manualDestMode, manualDestError, onTransfer, onCopySelectedText, onManualDestSelect, onCancelManualDest, transferResult } = props;
  if (selectedCount === 0) return null;
  return (
    <footer className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-[12px] leading-[1.5] text-[var(--color-text-secondary)]"><span className="font-medium text-[var(--color-text)]">{selectedCount}</span> selected</div>
          <div className="inline-flex shrink-0 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-0.5">
            {(['append', 'replace'] as const).map((m) => (
              <button key={m} type="button" onClick={() => onModeChange(m)} className={cn('h-8 min-w-[72px] rounded-[4px] px-3 text-[12px] font-medium transition-colors', mode === m ? 'bg-[var(--color-surface)] text-[var(--color-text)] shadow-sm' : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]')}>
                {m === 'append' ? 'Append' : 'Replace'}
              </button>
            ))}
          </div>
        </div>

        <Button size="lg" className="w-full" onClick={onTransfer} disabled={isTransferring || !canTransfer || isRestricted} loading={isTransferring}>
          {isTransferring ? 'Transferring...' : `Transfer to ${platformLabel}`}
        </Button>

        {isRestricted && <div className="text-[12px] leading-[1.5] text-[var(--color-text-secondary)]">Direct transfer is unavailable on this page. Copy selected text instead.</div>}
        {noDestination && !isRestricted && (
          <div className="flex items-center gap-2 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-2.5 py-2">
            <div className="min-w-0 flex-1 text-[12px] leading-[1.5] text-[var(--color-text-secondary)]">{manualDestError || 'No destination field detected.'}</div>
            <Button variant="outline" size="sm" className="h-8 shrink-0 px-3" onClick={manualDestMode ? onCancelManualDest : onManualDestSelect} disabled={isTransferring}>
              {manualDestMode ? 'Cancel' : 'Choose field'}
            </Button>
          </div>
        )}
        {manualDestError && !noDestination && <div className="text-[12px] leading-[1.5] text-[var(--color-danger)]">{manualDestError}</div>}

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="h-8 px-2 text-[12px]" disabled={selectedCount === 0} onClick={onCopySelectedText}><Copy size={14} />Copy selected text</Button>
          {transferResult && <div className="min-w-0 flex-1 truncate text-right text-[12px] leading-[1.5] text-[var(--color-text-secondary)]" title={transferResult}>{transferResult}</div>}
        </div>
      </div>
    </footer>
  );
}
