import { Moon, Sun, Monitor, Settings, RotateCcw, ArrowDownToLine } from 'lucide-react';
import { cn } from '../ui/primitives';
import { BrandMark, BrandWordmark } from '../brand/BrandLogo';
import { Button } from '../ui/primitives';

interface HeaderProps {
  platform: {
    label: string;
    platform: string;
    canInsertText: boolean;
    canAttachFiles: boolean;
    contentScriptConnected: boolean;
    url?: string;
    tabId?: number;
    error?: string;
    isRestricted?: boolean;
  } | null;
  theme: 'light' | 'dark' | 'system';
  onThemeToggle: () => void;
  onSettingsOpen: () => void;
  onRefresh: () => void;
  onReconnect?: () => void;
}

export function Header({
  platform,
  theme,
  onThemeToggle,
  onSettingsOpen,
  onRefresh,
  onReconnect,
}: HeaderProps) {
  const isRestricted = platform?.isRestricted;
  const isConnected = platform?.contentScriptConnected;

  const statusIndicator = isRestricted ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)]" />
      <span>Browser page · Limited access</span>
    </span>
  ) : isConnected ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-success)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-success)]" />
      <span>{platform?.label} · Ready</span>
    </span>
  ) : platform?.tabId ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-warning)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-warning)]" />
      <span>{platform?.label ?? 'Unsupported page'} · Reconnect required</span>
      {onReconnect && (
        <Button
          variant="ghost"
          size="icon"
          title="Reconnect content script"
          onClick={onReconnect}
          aria-label="Reconnect"
        >
          <RotateCcw size={12} />
        </Button>
      )}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)]" />
      <span>Detecting site…</span>
    </span>
  );

  return (
    <header className={cn(
      'border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 flex-shrink-0',
    )}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark size={32} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold leading-tight text-[var(--color-text)]">
              <BrandWordmark />
            </div>
            <div className="text-[11px] text-[var(--color-text-secondary)] truncate">
              Copy anything. Paste anywhere.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            title="Refresh"
            aria-label="Refresh"
          >
            <ArrowDownToLine size={14} className="rotate-180" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onThemeToggle}
            title={
              theme === 'dark' ? 'Switch to light theme' :
              theme === 'light' ? 'Switch to system theme' : 'Switch to dark theme'
            }
            aria-label={
              theme === 'dark' ? 'Light theme' :
              theme === 'light' ? 'System theme' : 'Dark theme'
            }
          >
            {theme === 'dark' ? <Sun size={14} /> : theme === 'light' ? <Monitor size={14} /> : <Moon size={14} />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onSettingsOpen}
            title="Settings"
            aria-label="Settings"
          >
            <Settings size={14} />
          </Button>
        </div>
      </div>
      <div className="mt-2">{statusIndicator}</div>
    </header>
  );
}