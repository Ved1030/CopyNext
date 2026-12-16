import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { PanelRightOpen, TextSelect, Camera, FilePlus, Settings, ShieldCheck, FolderOpen, Plus } from 'lucide-react';
import { Button } from '@/components/ui';
import { BrandMark, BrandWordmark } from '@/components';
import { Toaster, useToast } from '@/components/ui/Toast';
import { createCollection, isEncryptedStorageEnabled, listCollections, setPendingCapture } from '@/database';
import { getPrivacyConsent, hasCurrentPrivacyConsent } from '@/services/privacy-consent';

const RESTRICTED_SCHEMES = ['chrome:', 'chrome-search:', 'chrome-extension:', 'edge:', 'about:', 'moz-extension:', 'brave:', 'vivaldi:'];
function isRestrictedPage(url?: string): boolean { if (!url) return false; try { return RESTRICTED_SCHEMES.includes(new URL(url).protocol); } catch { return false; } }

export default function App() {
  const { showToast } = useToast();
  const [platform, setPlatform] = useState('Detecting...');
  const [collection, setCollection] = useState<{ name: string; count: number } | null>(null);
  const [restricted, setRestricted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [consentRequired, setConsentRequired] = useState(true);

  async function load() {
    const consent = await getPrivacyConsent();
    const allowed = hasCurrentPrivacyConsent(consent);
    setConsentRequired(!allowed);
    if (!allowed) {
      setPlatform('Privacy review required');
      setCollection(null);
      return;
    }
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url || '';
    setRestricted(isRestrictedPage(url));
    try { setPlatform(url ? new URL(url).hostname : 'No active page'); } catch { setPlatform('No active page'); }
    const state = (await browser.storage.local.get('cliprelay_selected_collection')) as Record<string, string | undefined>;
    const cols = await listCollections();
    const selectedId = cols.some(c => c.id === state.cliprelay_selected_collection) ? state.cliprelay_selected_collection : cols[0]?.id;
    if (selectedId) {
      const c = cols.find(x => x.id === selectedId);
      if (c) setCollection({ name: c.name, count: c.itemCount });
    } else {
      setCollection(null);
    }
  }
  useEffect(() => { void load(); }, []);

  const openSidePanel = async () => {
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (browser.sidePanel?.open && tab?.windowId !== undefined) { await browser.sidePanel.open({ windowId: tab.windowId }); window.close(); return; }
      showToast('Side panel is unavailable here. Open it from the browser side panel menu.', 'warning');
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not open side panel.', 'error'); }
  };

  const ensureCollection = async () => {
    const cols = await listCollections();
    if (cols.length > 0) return cols[0]!;
    setCreating(true);
    return null;
  };

  const createFirst = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const col = await createCollection(trimmed);
      await browser.storage.local.set({ cliprelay_selected_collection: col.id });
      setName(''); setCreating(false);
      await load();
      showToast('Collection created.', 'success');
      await openSidePanel();
    } catch (e) { showToast(e instanceof Error ? e.message : 'Failed to create collection.', 'error'); }
    finally { setBusy(false); }
  };

  const captureSelection = async () => {
    if (consentRequired) { await openSidePanel(); return; }
    const cols = await listCollections();
    if (!cols.length) { await ensureCollection(); return; }
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) { showToast('No active tab.', 'error'); return; }
    if (isRestrictedPage(tab.url)) { showToast('Selection capture is not available on this browser page.', 'error'); return; }
    try {
      const res = await browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_SELECTION' }) as any;
      if (res?.ok && res.capture) {
        const pending = { ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title };
        await setPendingCapture(pending);
        await openSidePanel();
      } else { showToast(res?.error || 'No selection found on this page.', 'error'); }
    } catch { showToast('Cannot access this page. Reload it and try again.', 'error'); }
  };

  const openForAction = async () => {
    if (consentRequired) { await openSidePanel(); return; }
    const cols = await listCollections();
    if (!cols.length) { await ensureCollection(); return; }
    await openSidePanel();
  };

  return (
    <div className="w-[340px] overflow-x-hidden bg-[var(--color-bg)] p-4 text-[var(--color-text)]">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark size={34} />
          <div className="min-w-0">
            <div className="text-[17px] font-semibold leading-tight"><BrandWordmark /></div>
            <div className="mt-0.5 text-[12px] text-[var(--color-text-secondary)]">Copy anything. Paste anywhere.</div>
          </div>
        </div>
        <button onClick={() => void openSidePanel()} className="rounded-[8px] p-2 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-text)]" aria-label="Settings / open panel" title="Open ClipRelay">
          <Settings size={16} />
        </button>
      </div>

      <div className="mb-4 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5">
        <div className="flex items-center gap-2 text-[12px]">
          <span className={`h-1.5 w-1.5 rounded-full ${restricted ? 'bg-[var(--color-text-secondary)]' : 'bg-[var(--color-success)]'}`} />
          <span className="min-w-0 truncate text-[var(--color-text)]">{platform}</span>
          <span className="shrink-0 text-[var(--color-text-secondary)]">{restricted ? 'Limited' : 'Ready'}</span>
        </div>
        <div className="mt-2 flex items-center gap-2 text-[12px] text-[var(--color-text-secondary)]">
          <FolderOpen size={13} className="shrink-0" />
          {collection ? <span className="min-w-0 truncate"><span className="font-medium text-[var(--color-text)]">{collection.name}</span> · {collection.count} items</span> : <span>No collection yet</span>}
        </div>
      </div>

      {!collection && creating ? (
        <div className="mb-3 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
          <label className="mb-1.5 block text-[12px] font-medium text-[var(--color-text)]" htmlFor="popup-new-collection">Collection name</label>
          <input id="popup-new-collection" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void createFirst(); if (e.key === 'Escape') setCreating(false); }} placeholder="e.g. Research" className="h-10 w-full rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-[13px] outline-none focus:border-transparent focus:ring-2 focus:ring-[var(--color-accent)]" autoFocus />
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setCreating(false)} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={() => void createFirst()} loading={busy} disabled={!name.trim() || busy}>Create</Button>
          </div>
        </div>
      ) : null}

      {consentRequired ? (
        <div className="mb-3 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[12px] leading-5 text-[var(--color-text-secondary)]">Open ClipRelay to review the privacy disclosure before capturing or transferring content.</div>
      ) : !collection && !creating ? (
        <Button className="mb-3 w-full" onClick={() => setCreating(true)}><Plus size={15} />Create collection</Button>
      ) : (
        <Button className="mb-3 w-full" onClick={() => void openSidePanel()}><PanelRightOpen size={15} />Open ClipRelay</Button>
      )}

      <div className="grid grid-cols-1 gap-2">
        <Button variant="secondary" className="w-full justify-start" onClick={() => void captureSelection()} disabled={restricted || consentRequired}><TextSelect size={14} className="text-[var(--color-text-secondary)]" />Save selection</Button>
        <Button variant="secondary" className="w-full justify-start" onClick={() => void openForAction()} disabled={restricted || consentRequired}><Camera size={14} className="text-[var(--color-text-secondary)]" />Screenshot</Button>
        <Button variant="secondary" className="w-full justify-start" onClick={() => void openForAction()} disabled={consentRequired}><FilePlus size={14} className="text-[var(--color-text-secondary)]" />Add files</Button>
      </div>

      <div className="mt-4 flex items-center gap-2 border-t border-[var(--color-border)] pt-3 text-[11px] text-[var(--color-text-secondary)]">
        <ShieldCheck size={12} className="shrink-0 text-[var(--color-success)]" />
        <span>Local-first. No account required.</span>
      </div>
      <Toaster />
    </div>
  );
}
