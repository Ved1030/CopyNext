import { ShieldCheck, Trash2, Sun, Moon, Monitor, X } from 'lucide-react';
import { Button } from '../ui/primitives';
import { BrandMark, BrandWordmark } from '../brand/BrandLogo';
import { formatBytes } from '../../utils';

interface SettingsPanelProps {
  storage: { bytes: number; collections: number; items: number; attachments: number } | null;
  onClose: () => void;
  onClearAll: () => void;
  onWithdrawConsent: () => void;
  attachmentRetentionEnabled: boolean;
  onAttachmentRetentionChange: (enabled: boolean) => void;
  theme: { dark: boolean; system: 'light' | 'dark' | 'system'; setTheme: (t: 'light' | 'dark' | 'system') => void };
}

export function SettingsPanel({ storage, onClose, onClearAll, onWithdrawConsent, attachmentRetentionEnabled, onAttachmentRetentionChange, theme }: SettingsPanelProps) {
  const { system, setTheme } = theme;
  return (
    <div className="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
        <div>
          <div className="text-[14px] font-semibold text-[var(--color-text)]">Settings</div>
          <div className="text-[12px] text-[var(--color-text-secondary)]">Local-only preferences and storage.</div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close settings"><X size={15} /></Button>
      </div>

      <div className="space-y-4 px-4 py-4">
        <section className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Appearance</div>
          <div className="flex flex-wrap gap-2">
            <Button variant={system === 'light' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('light')}><Sun size={13} />Light</Button>
            <Button variant={system === 'dark' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('dark')}><Moon size={13} />Dark</Button>
            <Button variant={system === 'system' ? 'primary' : 'outline'} size="sm" onClick={() => setTheme('system')}><Monitor size={13} />System</Button>
          </div>
        </section>

        <section className="space-y-2 border-t border-[var(--color-border)] pt-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Transfer</div>
          <div className="space-y-1 text-[12px] leading-5 text-[var(--color-text-secondary)]">
            <div>Metadata is off by default for clean transfers.</div>
            <div>Attachments transfer as real files, not filenames.</div>
            <div>Prompt submission is always manual.</div>
          </div>
        </section>

        <section className="space-y-2 border-t border-[var(--color-border)] pt-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Storage</div>
          <div className="grid grid-cols-2 gap-2 text-[12px]">
            <div className="rounded-[8px] bg-[var(--color-surface-elevated)] px-3 py-2"><div className="text-[var(--color-text-secondary)]">Collections</div><div className="font-medium text-[var(--color-text)]">{storage?.collections ?? 0}</div></div>
            <div className="rounded-[8px] bg-[var(--color-surface-elevated)] px-3 py-2"><div className="text-[var(--color-text-secondary)]">Items</div><div className="font-medium text-[var(--color-text)]">{storage?.items ?? 0}</div></div>
            <div className="rounded-[8px] bg-[var(--color-surface-elevated)] px-3 py-2"><div className="text-[var(--color-text-secondary)]">Attachments</div><div className="font-medium text-[var(--color-text)]">{storage?.attachments ?? 0}</div></div>
            <div className="rounded-[8px] bg-[var(--color-surface-elevated)] px-3 py-2"><div className="text-[var(--color-text-secondary)]">Local data</div><div className="font-medium text-[var(--color-text)]">{storage ? formatBytes(storage.bytes) : '...'}</div></div>
          </div>
          <p className="text-[12px] leading-5 text-[var(--color-text-secondary)]">Data is stored locally in your browser (IndexedDB). It is not encrypted or synced.</p>
          <Button variant="danger" size="sm" onClick={onClearAll}><Trash2 size={12} />Clear local data</Button>
        </section>

        <section className="space-y-2 border-t border-[var(--color-border)] pt-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Privacy</div>
          <div className="space-y-1 text-[12px] leading-5 text-[var(--color-text-secondary)]">
            <div className="flex items-center gap-1.5 text-[var(--color-text)]"><ShieldCheck size={13} className="text-[var(--color-success)]" />Your content stays in your browser.</div>
            <div>No account, backend, or cloud sync.</div>
            <div>Content is transferred only when you take an action.</div>
            <div>Destination websites may upload attachments immediately after insertion.</div>
          </div>
        </section>

        <section className="space-y-2 border-t border-[var(--color-border)] pt-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Consent</div>
          <p className="text-[12px] leading-5 text-[var(--color-text-secondary)]">Withdraw consent to pause webpage, clipboard, screenshot, file, and destination access. Existing local collections are preserved.</p>
          <Button variant="outline" size="sm" onClick={onWithdrawConsent}><ShieldCheck size={12} />Withdraw privacy consent</Button>
        </section>

        <section className="space-y-2 border-t border-[var(--color-border)] pt-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Composer capture</div>
          <label className="flex items-start gap-2 text-[12px] text-[var(--color-text)]">
            <input
              type="checkbox"
              aria-label="Temporarily retain composer attachments"
              checked={attachmentRetentionEnabled}
              onChange={(event) => onAttachmentRetentionChange(event.target.checked)}
              className="mt-0.5"
            />
            <span>Temporarily retain composer attachments</span>
          </label>
          <p className="text-[12px] leading-5 text-[var(--color-text-secondary)]">Files from the active composer are kept in memory briefly so Save prompt can capture uploads before a website clears its file input. Files are never stored until you choose Save prompt.</p>
        </section>

        <section className="flex items-center gap-3 border-t border-[var(--color-border)] pt-4">
          <BrandMark size={36} />
          <div>
            <div className="font-semibold"><BrandWordmark /></div>
            <div className="text-[12px] text-[var(--color-text-secondary)]">Copy anything. Paste anywhere.</div>
          </div>
        </section>
      </div>
    </div>
  );
}
