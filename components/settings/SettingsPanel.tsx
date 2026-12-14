import { ShieldCheck, Trash2, Sun, Moon, Monitor, X } from 'lucide-react';
import { cn } from '../ui/primitives';
import { Button } from '../ui/primitives';
import { Card } from '../ui/primitives';
import { BrandMark, BrandWordmark } from '../brand/BrandLogo';
import { formatBytes } from '../../utils';

interface SettingsPanelProps {
  storage: { bytes: number; collections: number; items: number; attachments: number } | null;
  onClose: () => void;
  onClearAll: () => void;
  theme: { dark: boolean; system: 'light' | 'dark' | 'system'; setTheme: (t: 'light' | 'dark' | 'system') => void };
}

export function SettingsPanel({ storage, onClose, onClearAll, theme }: SettingsPanelProps) {
  const { dark, system, setTheme } = theme;

  return (
    <Card className="p-3 space-y-4" variant="elevated">
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium">Settings</div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close settings">
          <X size={14} />
        </Button>
      </div>

      <div className="space-y-3 pt-2 border-t border-[var(--color-border)]">
        <div className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">Appearance</div>
        <div className="flex gap-2">
          <Button variant={system === 'light' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('light')}>
            <Sun size={13} />Light
          </Button>
          <Button variant={system === 'dark' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('dark')}>
            <Moon size={13} />Dark
          </Button>
          <Button variant={system === 'system' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('system')}>
            <Monitor size={13} />System
          </Button>
        </div>
      </div>

      <div className="space-y-3 pt-2 border-t border-[var(--color-border)]">
        <div className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">Transfer</div>
        <div className="text-xs text-[var(--color-text-secondary)] space-y-1">
          <div>Metadata options remain disabled by default for clean transfers.</div>
          <div>Attachments transfer as actual files, not filenames.</div>
          <div>Prompt submission is always manual.</div>
        </div>
      </div>

      <div className="space-y-3 pt-2 border-t border-[var(--color-border)]">
        <div className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">Storage</div>
        <div className="text-xs text-[var(--color-text-secondary)] space-y-1">
          <div>Collections: {storage?.collections ?? 0} · Items: {storage?.items ?? 0} · Attachments: {storage?.attachments ?? 0}</div>
          <div>Local storage: {storage ? formatBytes(storage.bytes) : '...'}</div>
          <div>Data is stored locally in your browser (IndexedDB). Not encrypted or synced.</div>
        </div>
        <div className="flex gap-2 pt-2">
          <Button variant="danger" size="sm" onClick={onClearAll}>
            <Trash2 size={12} />Clear local data
          </Button>
        </div>
      </div>

      <div className="space-y-3 pt-2 border-t border-[var(--color-border)]">
        <div className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">Privacy</div>
        <div className="text-xs text-[var(--color-text-secondary)] space-y-1">
          <div className="flex items-center gap-1.5">
            <ShieldCheck size={12} className="shrink-0 text-[var(--color-success)]" />
            Your content stays in your browser.
          </div>
          <div>No account, backend, or cloud sync required.</div>
          <div>Content is transferred only through explicit user action.</div>
          <div>Destination websites may upload attachments immediately when inserted.</div>
          <div>Prompt submission remains your responsibility.</div>
        </div>
      </div>

      <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
        <div className="flex items-center gap-3">
          <BrandMark size={36} />
          <div>
            <div className="font-semibold">
              <BrandWordmark />
            </div>
            <div className="text-xs text-[var(--color-text-secondary)]">Copy anything. Paste anywhere.</div>
            <div className="text-xs text-[var(--color-text-secondary)] mt-1">Version from manifest</div>
          </div>
        </div>
      </div>
    </Card>
  );
}