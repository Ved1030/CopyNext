import { Moon, Sun, Monitor, Settings, RotateCcw } from 'lucide-react';
import { cn } from '../ui/primitives';
import { BrandMark, BrandWordmark } from '../brand/BrandLogo';
import { Button } from '../ui/primitives';

interface HeaderProps {
  platform: { label: string; platform: string; canInsertText: boolean; canAttachFiles: boolean; contentScriptConnected: boolean; url?: string; tabId?: number; error?: string; isRestricted?: boolean; } | null;
  theme: 'light' | 'dark' | 'system';
  onThemeToggle: () => void;
  onSettingsOpen: () => void;
  onRefresh: () => void;
  onReconnect?: () => void;
}

export function Header({ platform, theme, onThemeToggle, onSettingsOpen, onRefresh, onReconnect }: HeaderProps) {
  const isRestricted = platform?.isRestricted;
  const isConnected = platform?.contentScriptConnected;
  const status = isRestricted
    ? { dot: 'bg-[var(--color-text-secondary)]', text: 'Browser page · Limited access', tone: 'text-[var(--color-text-secondary)]' }
    : isConnected
      ? { dot: 'bg-[var(--color-success)]', text: `${platform?.label ?? 'Site'} · Ready`, tone: 'text-[var(--color-text-secondary)]' }
      : platform?.tabId
        ? { dot: 'bg-[var(--color-warning)]', text: `${platform?.label ?? 'Page'} · Reconnect required`, tone: 'text-[var(--color-warning)]' }
        : { dot: 'bg-[var(--color-text-secondary)]', text: 'Detecting destination…', tone: 'text-[var(--color-text-secondary)]' };

  return (
    <header className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark size={34} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[17px] font-semibold leading-tight text-[var(--color-text)]"><BrandWordmark /></div>
            <div className="mt-0.5 truncate text-[12px] text-[var(--color-text-secondary)]">Copy anything. Paste anywhere.</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={onThemeToggle} title={theme === 'dark' ? 'Switch to light theme' : theme === 'light' ? 'Switch to system theme' : 'Switch to dark theme'} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={15} /> : theme === 'light' ? <Monitor size={15} /> : <Moon size={15} />}
          </Button>
          <Button variant="ghost" size="icon" onClick={onSettingsOpen} title="Settings" aria-label="Settings">
            <Settings size={15} />
          </Button>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2 text-[11px]">
        <span className={cn('inline-flex items-center gap-1.5 min-w-0', status.tone)}>
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', status.dot)} />
          <span className="truncate">{status.text}</span>
        </span>
        {!isRestricted && !isConnected && platform?.tabId && onReconnect && (
          <button onClick={onReconnect} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]">
            <RotateCcw size={11} />Reconnect
          </button>
        )}
        <button onClick={onRefresh} className="ml-auto rounded px-1.5 py-0.5 text-[11px] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-text)]">Refresh</button>
      </div>
    </header>
  );
}
