import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { PanelRightOpen, FileText } from 'lucide-react';

export default function App() {
  const [status, setStatus] = useState('Ready');
  const [platform, setPlatform] = useState('Detecting...');

  useEffect(() => {
    (async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      const url = tab?.url || '';
      try {
        const host = url ? new URL(url).hostname : '';
        setPlatform(host || 'No active page');
      } catch { setPlatform('No active page'); }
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
        await browser.storage.local.set({ copynext_pending_capture: { ...res.capture, sourceUrl: res.capture.sourceUrl ?? tab.url, sourceTitle: res.capture.sourceTitle ?? tab.title } });
        await openSidePanel();
      } else {
        setStatus(res?.error || 'No selection found on page.');
      }
    } catch {
      setStatus('Cannot access this page. Reload it and try again.');
    }
  };

  return (
    <div className="w-[340px] min-h-[220px] bg-[var(--bg)] text-[var(--text)] p-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-9 w-9 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center font-semibold">CN</div>
        <div>
          <div className="font-semibold text-base leading-tight">CopyNext</div>
          <div className="text-xs text-[var(--muted)]">Copy anything. Paste anywhere.</div>
        </div>
      </div>
      <div className="text-xs text-[var(--muted)] mb-3 truncate">Active page: {platform}</div>
      <div className="space-y-2">
        <button onClick={() => void openSidePanel()} className="w-full h-9 rounded-md bg-[var(--accent)] text-white text-sm font-medium flex items-center justify-center gap-2 hover:opacity-90">
          <PanelRightOpen size={15} /> Open side panel
        </button>
        <button onClick={() => void captureSelection()} className="w-full h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] text-sm flex items-center justify-center gap-2 hover:bg-[var(--surface-2)]">
          <FileText size={15} /> Capture selection
        </button>
      </div>
      <div className="mt-3 text-[11px] text-[var(--muted)]">{status}</div>
    </div>
  );
}
