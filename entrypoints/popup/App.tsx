import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { PanelRightOpen, FileText, Camera, FilePlus, Settings, ShieldCheck, FolderOpen } from 'lucide-react';
import { Button, cn } from '@/components/ui';
import { BrandMark, BrandWordmark } from '@/components';

export default function App() {
  const [status, setStatus] = useState('Ready');
  const [platform, setPlatform] = useState<string>('Detecting...');
  const [collection, setCollection] = useState<{ name: string; count: number } | null>(null);

  useEffect(() => {
    (async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      const url = tab?.url || '';
      try {
        const host = url ? new URL(url).hostname : '';
        setPlatform(host || 'No active page');
      } catch { setPlatform('No active page'); }

      // Load current collection
      const state = (await browser.storage.local.get('cliprelay_selected_collection')) as Record<string, string | undefined>;
      const collectionId = state.cliprelay_selected_collection;
      if (collectionId) {
        const db = await import('@/database/db').then(m => m.db);
        const col = await db.collections.get(collectionId);
        if (col) {
          const items = await db.items.where('collectionId').equals(collectionId).count();
          setCollection({ name: col.name, count: items });
        }
      }
    })();
  }, []);

  const openSidePanel = async () => {
    try {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (browser.sidePanel?.open && tab?.windowId !== undefined) {
        await browser.sidePanel.open({ windowId: tab.windowId });
        window.close();
        return;
      }
      setStatus('Side panel API unavailable. Open from browser side panel menu.');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not open side panel.');
    }
  };

  const captureSelection = async () => {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) { setStatus('No active tab.'); return; }
    try {
      const res = await browser.tabs.sendMessage(tab.id, { type: 'CAPTURE_SELECTION' }) as any;
      if (res?.ok && res.capture) {
        await browser.storage.local.set({ cliprelay_pending_capture: { ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title } });
        await openSidePanel();
      } else {
        setStatus(res?.error || 'No selection found on page.');
      }
    } catch {
      setStatus('Cannot access this page. Reload it and try again.');
    }
  };

  return (
    <div className="w-[350px] min-h-[260px] bg-[var(--bg)] text-[var(--text)] p-4">
      <div className="flex items-center gap-3 mb-4">
        <BrandMark size={36} />
        <div>
          <div className="flex items-center gap-1 font-semibold text-base leading-tight">
            <BrandWordmark />
          </div>
          <div className="text-xs text-[var(--muted)]">Copy anything. Paste anywhere.</div>
        </div>
      </div>

      <div className="space-y-1.5 text-xs text-[var(--muted)] mb-3">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--accent)}" />
          <span>Active page: <span className="text-[var(--text)] font-medium truncate max-w-[200px]">{platform}</span></span>
        </div>
        {collection && (
          <div className="flex items-center gap-1.5">
            <FolderOpen size={11} className="text-[var(--muted)]" />
            <span>Collection: <span className="text-[var(--text)] font-medium truncate max-w-[180px]">{collection.name}</span> ({collection.count} items)</span>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Button className="w-full h-10 justify-center" onClick={() => void openSidePanel()}>
          <PanelRightOpen size={15} /> Open ClipRelay
        </Button>
        <Button variant="secondary" className="w-full h-10 justify-center" onClick={() => void captureSelection()}>
          <FileText size={14} /> Save selection
        </Button>
        <Button variant="secondary" className="w-full h-10 justify-center" onClick={() => void openSidePanel()}>
          <Camera size={14} /> Screenshot
        </Button>
        <Button variant="secondary" className="w-full h-10 justify-center" onClick={() => void openSidePanel()}>
          <FilePlus size={14} /> Add files
        </Button>
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--border)] space-y-1.5 text-[10px] text-[var(--muted)]">
        <div className="flex items-center gap-1.5">
          <ShieldCheck size={10} className="text-[var(--success)]" />
          <span>Local-first. No cloud sync. No account required.</span>
        </div>
        <div className="text-center opacity-70">{status}</div>
      </div>
    </div>
  );
}