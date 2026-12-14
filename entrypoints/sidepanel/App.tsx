import { saveScreenshot } from '@/services/screenshot.service';
import { saveClipboard, savePastedText } from '@/services/clipboard.service';
import { getActiveTab, sendMessageToTab } from '@/services/messaging.service';
import { useEffect, useMemo, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import {
  Plus, Search, FolderOpen, Trash2, Copy, Download, Upload, Pencil, Check, X,
  FileText, Image as ImageIcon, FileUp, ArrowDownToLine, Moon, Sun, PanelLeft, Settings, ChevronUp, ChevronDown, RotateCcw, CheckSquare, Square
} from 'lucide-react';
import { Badge, Button, Card, Input, Textarea, cn } from '@/components/ui/primitives';
import { useAppStore } from '@/stores/app.store';
import { getSelectedItemIds, useTransferStore } from '@/stores/transfer.store';
import {
  createCollection, deleteCollection, duplicateCollection, listCollections, listItems, renameCollection,
  deleteItem, getStorageUsage, clearAllData, updateItemContent, moveItem, getAttachment, deleteAllItemsInCollection,
} from '@/database';
import { saveCaptureToCollection, saveFilesToCollection } from '@/services/capture.service';
import { getActivePlatformInfo, transferCollectionToActiveTab, formatTransferText } from '@/services';
import type { CapturePayload, CollectionWithStats, ItemWithAttachments } from '@/types';
import { formatBytes, hostFromUrl } from '@/utils';

type View = 'collections' | 'detail';

const THEME_KEY = 'copynext_theme';

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => { browser.storage.local.get(THEME_KEY).then((v) => { const d = v[THEME_KEY] === 'dark'; setDark(d); document.documentElement.classList.toggle('dark', d); }); }, []);
  const toggle = async () => {
    const next = !dark; setDark(next); document.documentElement.classList.toggle('dark', next);
    await browser.storage.local.set({ [THEME_KEY]: next ? 'dark' : 'light' });
  };
  return { dark, toggle };
}

export default function App() {
  const { dark, toggle } = useTheme();
  const store = useAppStore();
  const transfer = useTransferStore();
  const [view, setView] = useState<View>('collections');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [platform, setPlatform] = useState<{ label: string; platform: string; canInsertText: boolean; canAttachFiles: boolean; contentScriptConnected: boolean; url?: string; tabId?: number; error?: string } | null>(null);
  const platformRequestRef = useRef(0);
  const [capturing, setCapturing] = useState(false);
  const [note, setNote] = useState('');
  const [pendingCapture, setPendingCapture] = useState<CapturePayload | null>(null);
  const [storage, setStorage] = useState<{ bytes: number; collections: number; items: number; attachments: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pendingAttachmentSelected, setPendingAttachmentSelected] = useState<Record<number, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedCollection = useMemo(() => store.collections.find((c) => c.id === store.selectedCollectionId) ?? null, [store.collections, store.selectedCollectionId]);
  const filtered = useMemo(() => {
    const q = store.search.trim().toLowerCase();
    if (!q) return store.collections;
    return store.collections.filter((c) => c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q));
  }, [store.collections, store.search]);

  async function refreshCollections(selectId?: string) {
    store.setLoadingCollections(true);
    try {
      const cols = await listCollections();
      store.setCollections(cols);
      const remembered = await browser.storage.local.get('copynext_selected_collection');
      const preferred = selectId ?? store.selectedCollectionId ?? remembered.copynext_selected_collection;
      const nextId = cols.some((c) => c.id === preferred) ? String(preferred) : cols[0]?.id ?? null;
      store.setSelectedCollectionId(nextId);
      if (nextId) {
        const items = await listItems(nextId);
        store.setItems(items);
      } else {
        store.setItems([]);
      }
    } catch (e) {
      store.setError(e instanceof Error ? e.message : 'Failed to load collections.');
    } finally {
      store.setLoadingCollections(false);
    }
  }

  async function refreshItems(collectionId: string) {
    store.setLoadingItems(true);
    try { store.setItems(await listItems(collectionId)); }
    catch (e) { store.setError(e instanceof Error ? e.message : 'Failed to load items.'); }
    finally { store.setLoadingItems(false); }
  }

  async function refreshPlatform() {
    const req = ++platformRequestRef.current;
    const info = await getActivePlatformInfo();
    if (req !== platformRequestRef.current) return;
    if (import.meta.env.DEV) {
      console.debug('[CopyNext] platform', { url: info.url, platform: info.platform, label: info.label, connected: info.contentScriptConnected, error: info.error });
    }
    if (info.ok) setPlatform({ label: info.label, platform: info.platform, canInsertText: info.canInsertText, canAttachFiles: info.canAttachFiles, contentScriptConnected: info.contentScriptConnected, url: info.url, tabId: info.tabId });
    else setPlatform({ label: info.label ?? 'Unavailable page', platform: info.platform ?? 'generic', canInsertText: false, canAttachFiles: false, contentScriptConnected: info.contentScriptConnected, url: info.url, tabId: info.tabId, error: info.error });
  }

  async function refreshStorage() { try { setStorage(await getStorageUsage()); } catch { /* ignore */ } }

  useEffect(() => {
    void refreshCollections();
    void refreshPlatform();
    void refreshStorage();
    browser.storage.local.get(['copynext_pending_capture', 'copynext_last_error']).then((v) => {
      if (v.copynext_pending_capture) setPendingCapture(v.copynext_pending_capture as CapturePayload);
      if (v.copynext_last_error) store.setError(String(v.copynext_last_error));
      if (v.copynext_pending_capture || v.copynext_last_error) browser.storage.local.remove(['copynext_pending_capture', 'copynext_last_error']);
    });
    const onChanged = (changes: Record<string, any>, area: string) => {
      if (area !== 'local') return;
      if (changes.copynext_capture_saved?.newValue) void refreshCollections(useAppStore.getState().selectedCollectionId ?? undefined);
      if (changes.copynext_last_error?.newValue) store.setError(String(changes.copynext_last_error.newValue));
      if (changes.copynext_pending_capture?.newValue) setPendingCapture(changes.copynext_pending_capture.newValue as CapturePayload);
    };
    const onFocus = () => { void refreshPlatform(); };
    const onActivated = () => { void refreshPlatform(); };
    const onUpdated = (_tabId: number, changeInfo: { status?: string; url?: string }) => {
      if (changeInfo.status === 'complete' || changeInfo.url) void refreshPlatform();
    };
    browser.storage.onChanged.addListener(onChanged);
    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      browser.storage.onChanged.removeListener(onChanged);
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (store.selectedCollectionId) void browser.storage.local.set({ copynext_selected_collection: store.selectedCollectionId });
    if (store.selectedCollectionId) void refreshItems(store.selectedCollectionId);
  }, [store.selectedCollectionId]);
  useEffect(() => { transfer.clearSelection(); }, [store.selectedCollectionId, transfer.clearSelection]);

  async function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const col = await createCollection(name);
      setNewName('');
      await refreshCollections(col.id);
      setView('detail');
      store.setNotice('Collection created.');
    } catch (e) { store.setError(e instanceof Error ? e.message : 'Could not create collection.'); }
    finally { setCreating(false); }
  }

  async function handleDeleteCollection(id: string) {
    if (!confirm('Delete this collection and all its items/attachments? This cannot be undone.')) return;
    await deleteCollection(id);
    if (store.selectedCollectionId === id) store.setSelectedCollectionId(null);
    await refreshCollections();
    setView('collections');
    store.setNotice('Collection deleted.');
  }

  async function handleDuplicate(id: string) {
    const c = await duplicateCollection(id);
    await refreshCollections(c?.id);
    store.setNotice('Collection duplicated.');
  }

  async function handleRename(id: string) {
    const name = editingName.trim();
    if (!name) return;
    await renameCollection(id, name);
    setEditingId(null);
    await refreshCollections(id);
  }

  async function handleAddNote() {
    if (!selectedCollection || !note.trim()) return;
    await saveCaptureToCollection(selectedCollection.id, { type: 'note', content: note, sourceUrl: platform?.url });
    setNote('');
    await refreshCollections(selectedCollection.id);
    store.setNotice('Note saved.');
  }

  async function handleFiles(files: FileList | File[]) {
    if (!selectedCollection) { store.setError('Select a collection first.'); return; }
    const arr = Array.from(files);
    if (!arr.length) return;
    try { await saveFilesToCollection(selectedCollection.id, arr, platform?.url); }
    catch (e) { store.setError(String(e)); return; }
    await refreshCollections(selectedCollection.id);
    store.setNotice(arr.length === 1 ? 'File saved.' : `${arr.length} files saved.`);
  }

  async function handleCaptureSelection() {
    if (!selectedCollection) { store.setError('Select a collection first.'); return; }
    const tab = await getActiveTab();
    if (!tab?.id) { store.setError('No active tab.'); return; }
    try {
      const res = await sendMessageToTab(tab.id, { type: 'CAPTURE_SELECTION' }) as any;
      if (!res?.ok || !res.capture) { store.setError(res?.error || 'No selection found.'); return; }
      await saveCaptureToCollection(selectedCollection.id, res.capture);
      await refreshCollections(selectedCollection.id);
      store.setNotice('Selection saved.');
    } catch (e) { store.setError(e instanceof Error ? e.message : 'Capture failed. Reload the page and try again.'); }
  }

  async function handleScreenshot() {
    if (!selectedCollection || capturing) return;
    setCapturing(true);
    try {
      await saveScreenshot(selectedCollection.id);
      await refreshCollections(selectedCollection.id);
      store.setNotice('Screenshot saved as PNG.');
    } catch (error) { store.setError(error instanceof Error ? error.message : 'Screenshot capture failed.'); }
    finally { setCapturing(false); }
  }

  async function handlePasteContent() {
    if (!selectedCollection) return;
    try {
      if (navigator.clipboard.read) await saveClipboard(selectedCollection.id, await navigator.clipboard.read());
      else await savePastedText(selectedCollection.id, '', await navigator.clipboard.readText());
      await refreshCollections(selectedCollection.id);
      store.setNotice('Readable clipboard content saved.');
    } catch { store.setError('Clipboard access was unavailable. Paste into the note box, or use Add files.'); }
  }

  async function handleSavePending() {
    if (!pendingCapture || !selectedCollection) { store.setError('Select a collection to save the pending capture.'); return; }
    const unavailable = (pendingCapture.attachments || []).filter((a) => a.status === 'unavailable' || !a.dataBase64);
    if ((pendingCapture.type === 'image' || pendingCapture.type === 'file') && !(pendingCapture.attachments || []).some((a) => a.dataBase64)) {
      store.setError('Original bytes were unavailable. Use Add files after downloading the file/image.'); return;
    }
    const attachments = (pendingCapture.attachments || []).filter((_, index) => pendingAttachmentSelected[index] !== false && !!_.dataBase64);
    const capture = { ...pendingCapture, attachments: attachments.length ? attachments : undefined };
    await saveCaptureToCollection(selectedCollection.id, capture);
    await browser.storage.local.remove('copynext_pending_capture');
    setPendingCapture(null);
    setPendingAttachmentSelected({});
    await refreshCollections(selectedCollection.id);
    store.setNotice(unavailable.length ? `Content saved. ${unavailable.length} attachment(s) were unavailable.` : 'Captured content saved.');
  }

  function getTransferIds() {
    return getSelectedItemIds(store.items.map((i) => i.id), transfer.selectedItemIds);
  }

  function buildTransferPreview() {
    const ids = new Set(getTransferIds());
    const selected = store.items.filter((i) => ids.has(i.id));
    const byItem = new Map<string, { filename: string; mimeType: string; size: number }[]>();
    for (const it of selected) byItem.set(it.id, it.attachments.map((a) => ({ filename: a.filename, mimeType: a.mimeType, size: a.size })));
    const text = formatTransferText(selected as any, byItem, transfer.format, transfer.formatOptions);
    const attachments = selected.flatMap((i) => i.attachments.map((a) => ({ name: a.filename, size: a.size })));
    return { text, attachments, itemCount: selected.length };
  }

  async function handleTransfer() {
    if (!selectedCollection) return;
    const ids = getTransferIds();
    if (!ids.length) { store.setError('No items selected for transfer.'); return; }
    await refreshPlatform();
    const live = await getActivePlatformInfo();
    if (!live.ok || (!live.canInsertText && !live.canAttachFiles)) { store.setError(live.error || 'No supported destination editor or file input detected.'); return; }
    if (platform?.url && live.url && platform.url !== live.url && !confirm(`Destination changed to ${live.label} (${hostFromUrl(live.url)}). Transfer there?`)) return;
    const preview = buildTransferPreview();
    const hasText = preview.text.trim().length > 0;
    const hasAttachments = preview.attachments.length > 0;
    if (!hasText && !hasAttachments) { store.setError('Nothing to transfer.'); return; }
    if (transfer.mode === 'replace' && !confirm(`Replace the current content in ${live.label}? This cannot be undone.`)) return;
    transfer.setIsTransferring(true);
    transfer.setLastResult(null);
    try {
      const res = await transferCollectionToActiveTab({ itemIds: ids, mode: transfer.mode, format: transfer.format, formatOptions: transfer.formatOptions, expectedTabId: live.tabId, expectedUrl: live.url });
      const attachmentSuccesses = res.attachments.filter((a) => a.ok).length;
      const partial = !res.ok && (res.textInserted || attachmentSuccesses > 0);
      const msg = res.ok
        ? `Transferred ${hasText ? 'text' : 'attachments'}${res.attachments.length ? ` (${attachmentSuccesses}/${res.attachments.length} attachment insertions attempted; upload unverified)` : ''}. Review before sending.`
        : partial
          ? `Partially transferred: ${res.textInserted ? 'text inserted' : 'text not inserted'}; ${attachmentSuccesses}/${res.attachments.length} attachment insertions attempted; upload unverified. ${res.error || ''}`
          : (res.error || 'Transfer failed.');
      transfer.setLastResult(msg);
      if (!res.ok) store.setError(msg); else store.setNotice(msg);
      if (res.warnings.length) store.setError(res.warnings.join(' '));
    } finally {
      transfer.setIsTransferring(false);
      void refreshPlatform();
    }
  }

  async function handleCopyItem(text: string) {
    await navigator.clipboard.writeText(text);
    store.setNotice('Copied to clipboard.');
  }

  async function handleDeleteItem(id: string) {
    if (!confirm('Remove this item?')) return;
    await deleteItem(id);
    if (selectedCollection) await refreshCollections(selectedCollection.id);
  }

  async function handleMove(itemId: string, dir: -1 | 1) {
    await moveItem(itemId, dir);
    if (selectedCollection) await refreshItems(selectedCollection.id);
  }

  async function handleClearAll() {
    if (!confirm('Clear all CopyNext local data? This cannot be undone.')) return;
    await clearAllData();
    store.setSelectedCollectionId(null);
    await refreshCollections();
    await refreshStorage();
    store.setNotice('All local data cleared.');
  }

  const header = (
    <div className="border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-md bg-[var(--accent)] text-white flex items-center justify-center font-semibold text-xs">CN</div>
          <div className="min-w-0">
            <div className="font-semibold leading-tight">CopyNext</div>
            <div className="text-[11px] text-[var(--muted)] truncate">Copy anything. Paste anywhere.</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => { void refreshPlatform(); void refreshCollections(); void refreshStorage(); }} title="Refresh">
            <ArrowDownToLine size={15} className="rotate-180" />
          </Button>
          <Button variant="ghost" size="icon" onClick={toggle} title="Toggle theme">{dark ? <Sun size={15} /> : <Moon size={15} />}</Button>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen((v) => !v)} title="Settings"><Settings size={15} /></Button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-[var(--muted)]">
        <span className={cn('inline-block h-1.5 w-1.5 rounded-full', platform?.contentScriptConnected ? 'bg-emerald-500' : 'bg-zinc-400')} />
        <span className="truncate">{platform?.label ?? 'Detecting site…'}{platform?.url ? ` · ${hostFromUrl(platform.url)}` : ''}</span>
        {!platform?.contentScriptConnected && platform?.tabId && (
          <Button variant="ghost" size="icon" title="Reconnect content script" onClick={async () => {
            try {
              await browser.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: platform.tabId } });
              void refreshPlatform();
            } catch { /* ignore */ }
          }}>
            <RotateCcw size={13} />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-full min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {header}
      <div className="p-3 space-y-3">
        {store.error && (
          <div className="rounded-md border border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300 px-3 py-2 text-xs flex items-start justify-between gap-2">
            <span>{store.error}</span>
            <button onClick={() => store.setError(null)} className="shrink-0 p-0.5"><X size={14} /></button>
          </div>
        )}
        {store.notice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300 px-3 py-2 text-xs flex items-start justify-between gap-2">
            <span>{store.notice}</span>
            <button onClick={() => store.setNotice(null)} className="shrink-0 p-0.5"><X size={14} /></button>
          </div>
        )}

        {pendingCapture && (
          <Card className="p-3 border-[var(--accent)]/30 bg-[var(--accent-soft)]/30">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-sm font-medium">Pending capture</div>
              <Button variant="ghost" size="icon" onClick={() => setPendingCapture(null)}><X size={14} /></Button>
            </div>
            <div className="text-xs text-[var(--muted)] mb-2 line-clamp-3 break-words">{pendingCapture.content.slice(0, 240) || pendingCapture.type}</div>
            {!!pendingCapture.attachments?.length && <div className="space-y-1 mb-2">
              <div className="text-[11px] font-medium">Attachments to review</div>
              {pendingCapture.attachments.map((a, index) => <label key={`${a.filename}-${index}`} className="flex items-start gap-2 text-[11px]">
                <input type="checkbox" checked={pendingAttachmentSelected[index] !== false && !!a.dataBase64} disabled={!a.dataBase64} onChange={(e) => setPendingAttachmentSelected((prev) => ({ ...prev, [index]: e.target.checked }))} />
                <span className="min-w-0"><span className="block truncate">{a.filename} · {formatBytes(a.size)}</span><span className={a.dataBase64 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>{a.dataBase64 ? 'Original bytes captured' : (a.note || 'Original bytes unavailable; use manual upload.')}</span></span>
              </label>)}
            </div>}
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => void handleSavePending()} disabled={!selectedCollection}>Save to selected collection</Button>
              {!selectedCollection && <span className="text-[11px] text-[var(--muted)]">Select a collection first.</span>}
            </div>
          </Card>
        )}

        {settingsOpen && (
          <Card className="p-3 space-y-3">
            <div className="flex items-center justify-between"><div className="text-sm font-medium">Settings & storage</div><Badge>{storage ? formatBytes(storage.bytes) : '...'}</Badge></div>
            <div className="text-xs text-[var(--muted)] space-y-1">
              <div>Collections: {storage?.collections ?? 0} · Items: {storage?.items ?? 0} · Attachments: {storage?.attachments ?? 0}</div>
              <div>Data is stored locally in your browser (IndexedDB). It is not encrypted storage and is not synced.</div>
              <div>Transferred text is visible to the destination site; attachments may upload immediately. You submit prompts manually.</div>
            </div>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" onClick={() => void handleClearAll()}><Trash2 size={13} />Clear local data</Button>
            </div>
          </Card>
        )}

        {/* Collections */}
        <Card className="p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="text-sm font-medium">Collections</div>
            <div className="text-[11px] text-[var(--muted)]">{store.collections.length}</div>
          </div>
          <div className="flex gap-2 mb-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <Input value={store.search} onChange={(e) => store.setSearch(e.target.value)} placeholder="Search collections..." className="pl-8" />
            </div>
          </div>
          <div className="flex gap-2 mb-3">
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New collection name" onKeyDown={(e) => { if (e.key === 'Enter') void handleCreate(); }} />
            <Button onClick={() => void handleCreate()} disabled={creating || !newName.trim()}><Plus size={14} />New</Button>
          </div>

          <div className="space-y-1 max-h-52 overflow-auto pr-1 scrollbar-thin">
            {store.loadingCollections && <div className="text-xs text-[var(--muted)] py-3 text-center">Loading collections…</div>}
            {!store.loadingCollections && filtered.length === 0 && (
              <div className="py-6 text-center">
                <FolderOpen size={22} className="mx-auto mb-2 text-[var(--muted)]" />
                <div className="text-sm font-medium">{store.collections.length === 0 ? 'No collections yet' : 'No matches'}</div>
                <div className="text-xs text-[var(--muted)] mt-1">{store.collections.length === 0 ? 'Create a collection to start saving content.' : 'Try a different search.'}</div>
              </div>
            )}
            {filtered.map((c) => (
              <button key={c.id} onClick={() => { store.setSelectedCollectionId(c.id); setView('detail'); }}
                className={cn('w-full text-left rounded-md border px-2.5 py-2 transition-colors', c.id === store.selectedCollectionId ? 'border-[var(--accent)] bg-[var(--accent-soft)]/40' : 'border-transparent hover:bg-[var(--surface-2)]')}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-[11px] text-[var(--muted)]">{c.itemCount} items · {formatBytes(c.totalBytes)}</div>
                  </div>
                  <div className="text-[10px] text-[var(--muted)] shrink-0">{new Date(c.updatedAt).toLocaleDateString()}</div>
                </div>
              </button>
            ))}
          </div>
        </Card>

        {/* Collection detail */}
        <Card className="p-3">
          {!selectedCollection ? (
            <div className="py-8 text-center text-[var(--muted)]">
              <PanelLeft size={22} className="mx-auto mb-2" />
              <div className="text-sm font-medium text-[var(--text)]">Select a collection</div>
              <div className="text-xs mt-1">Choose a collection to capture or transfer content.</div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {editingId === selectedCollection.id ? (
                    <div className="flex gap-2">
                      <Input value={editingName} onChange={(e) => setEditingName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void handleRename(selectedCollection.id); }} />
                      <Button size="icon" variant="secondary" onClick={() => void handleRename(selectedCollection.id)}><Check size={14} /></Button>
                      <Button size="icon" variant="ghost" onClick={() => setEditingId(null)}><X size={14} /></Button>
                    </div>
                  ) : (
                    <>
                      <div className="text-sm font-semibold truncate">{selectedCollection.name}</div>
                      <div className="text-[11px] text-[var(--muted)]">{selectedCollection.itemCount} items · {selectedCollection.attachmentCount} attachments · {formatBytes(selectedCollection.totalBytes)}</div>
                    </>
                  )}
                </div>
                {editingId !== selectedCollection.id && (
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" title="Rename" onClick={() => { setEditingId(selectedCollection.id); setEditingName(selectedCollection.name); }}><Pencil size={14} /></Button>
                    <Button variant="ghost" size="icon" title="Duplicate" onClick={() => void handleDuplicate(selectedCollection.id)}><Copy size={14} /></Button>
                    <Button variant="ghost" size="icon" title="Delete" onClick={() => void handleDeleteCollection(selectedCollection.id)}><Trash2 size={14} /></Button>
                  </div>
                )}
              </div>

              {/* Capture actions */}
              <div>
                <div className="text-[11px] font-medium text-[var(--muted)] mb-2 uppercase tracking-wide">Capture</div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void handleCaptureSelection()}><FileText size={13} />Save selection</Button>
                  <Button variant="secondary" size="sm" disabled={capturing} onClick={() => void handleScreenshot()}><ImageIcon size={13} />{capturing ? 'Capturing…' : 'Screenshot'}</Button>
                  <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}><FileUp size={13} />Add files</Button>
                  <Button variant="secondary" size="sm" onClick={() => void handlePasteContent()}>Paste content</Button>
                  <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => { if (e.target.files) void handleFiles(e.target.files); e.target.value = ''; }} />
                </div>
                {!platform?.contentScriptConnected && <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{platform?.error || 'Page access is unavailable. Check CopyNext site access in Chrome.'}</div>}
              </div>

              <div>
                <Textarea onPaste={(event) => {
                  if (!selectedCollection) return;
                  const files = Array.from(event.clipboardData.files);
                  const html = event.clipboardData.getData('text/html');
                  const plain = event.clipboardData.getData('text/plain');
                  if (files.length || html) {
                    event.preventDefault();
                    void (async () => {
                      if (files.length) await handleFiles(files);
                      if (html || plain) await savePastedText(selectedCollection.id, html, plain);
                      await refreshCollections(selectedCollection.id);
                      store.setNotice('Pasted content saved.');
                    })().catch((e) => store.setError(String(e)));
                  }
                }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note or paste content..." rows={3} />
                <div className="mt-2 flex justify-between items-center gap-2">
                  <span className="text-[11px] text-[var(--muted)]">Saved locally. Original content preserved.</span>
                  <Button size="sm" variant="secondary" onClick={() => void handleAddNote()} disabled={!note.trim()}>Save note</Button>
                </div>
              </div>

              {/* Transfer */}
              <div className="border-t border-[var(--border)] pt-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-medium text-[var(--muted)] uppercase tracking-wide">Transfer to page</div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <label className="flex items-center gap-1"><input type="radio" name="mode" checked={transfer.mode === 'append'} onChange={() => transfer.setMode('append')} />Append</label>
                    <label className="flex items-center gap-1"><input type="radio" name="mode" checked={transfer.mode === 'replace'} onChange={() => transfer.setMode('replace')} />Replace</label>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 mb-2 text-[11px] text-[var(--muted)]">
                  <span>{getTransferIds().length} item(s) selected</span>
                  <span>Only checked items transfer</span>
                </div>
                <Button className="w-full" onClick={() => void handleTransfer()} disabled={transfer.isTransferring || getTransferIds().length === 0 || (!platform?.canInsertText && !platform?.canAttachFiles)}>
                  {transfer.isTransferring ? 'Transferring…' : `Transfer ${getTransferIds().length} item${getTransferIds().length === 1 ? '' : 's'} to ${platform?.label || 'page'}`}
                </Button>
                {!platform?.canInsertText && !platform?.canAttachFiles && <div className="text-[11px] text-[var(--muted)] mt-2">No supported editor or file input detected. You can still copy or download items manually.</div>}
                <Button variant="secondary" size="sm" disabled={!getTransferIds().length} onClick={() => void handleCopyItem(buildTransferPreview().text)}>Copy selected text</Button>
                {transfer.lastResult && <div className="text-[11px] text-[var(--muted)] mt-2">{transfer.lastResult}</div>}
              </div>

              {/* Items */}
              <div className="border-t border-[var(--border)] pt-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-medium text-[var(--muted)] uppercase tracking-wide">Items</div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { transfer.selectAll(store.items.map((i) => i.id)); }} disabled={store.items.length === 0}><CheckSquare size={13} />Select all</Button>
                    <Button variant="ghost" size="sm" onClick={() => { transfer.deselectAll(); }} disabled={getTransferIds().length === 0}><Square size={13} />Deselect all</Button>
                    <Button variant="danger" size="sm" onClick={async () => {
                      if (!selectedCollection) return;
                      const count = store.items.length;
                      if (count === 0) return;
                      if (!confirm(`Delete all ${count} items from "${selectedCollection.name}"? This action cannot be undone.`)) return;
                      await deleteAllItemsInCollection(selectedCollection.id);
                      transfer.clearSelection();
                      await refreshCollections(selectedCollection.id);
                      store.setNotice(`Deleted ${count} item${count === 1 ? '' : 's'}.`);
                    }} disabled={store.items.length === 0}><Trash2 size={13} />Delete all</Button>
                  </div>
                </div>
                <div className="space-y-2 max-h-[45vh] overflow-auto pr-1 scrollbar-thin">
                  {store.loadingItems && <div className="text-xs text-[var(--muted)]">Loading items…</div>}
                  {!store.loadingItems && store.items.length === 0 && (
                    <div className="py-6 text-center text-[var(--muted)]">
                      <FileText size={20} className="mx-auto mb-2" />
                      <div className="text-sm font-medium text-[var(--text)]">This collection is empty</div>
                      <div className="text-xs mt-1">Save a selection, paste content, upload files, or take a screenshot.</div>
                    </div>
                  )}
                  {store.items.map((item) => (
                    <ItemCard key={item.id} item={item} selected={!!transfer.selectedItemIds[item.id]} showSelect
                      onToggle={() => transfer.toggleItem(item.id)}
                      onCopy={() => void handleCopyItem(item.content)}
                      onDelete={() => void handleDeleteItem(item.id)}
                      onMoveUp={() => void handleMove(item.id, -1)}
                      onMoveDown={() => void handleMove(item.id, 1)}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </Card>

        <div className="text-[10px] text-[var(--muted)] px-1 pb-2">
          Local-first. No cloud sync. Transfer shares selected content with the destination. Files may upload immediately; you submit prompts manually.
        </div>
      </div>
    </div>
  );
}

function ItemCard({ item, selected, showSelect, onToggle, onCopy, onDelete, onMoveUp, onMoveDown }: {
  item: ItemWithAttachments; selected: boolean; showSelect: boolean;
  onToggle: () => void; onCopy: () => void; onDelete: () => void; onMoveUp: () => void; onMoveDown: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const preview = item.content || (item.attachments[0]?.filename ?? '');
  return (
    <div className={cn('rounded-md border bg-[var(--surface)]', selected && showSelect ? 'border-[var(--accent)]' : 'border-[var(--border)]')}>
      <div className="p-2.5">
        <div className="flex items-start gap-2">
          {showSelect && <input type="checkbox" checked={selected} onChange={onToggle} className="mt-1" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1">
              <Badge>{item.type}</Badge>
              {item.role && <Badge>{item.role}</Badge>}
              {item.sourcePlatform && <span className="text-[10px] text-[var(--muted)]">{item.sourcePlatform}</span>}
            </div>
            <div className={cn('text-xs whitespace-pre-wrap break-words', expanded ? '' : 'line-clamp-4')}>{preview || <span className="text-[var(--muted)]">(empty)</span>}</div>
            {item.attachments.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.attachments.map((a) => (
                  <AttachmentChip key={a.id} attachmentId={a.id} filename={a.filename} mimeType={a.mimeType} size={a.size} />
                ))}
              </div>
            )}
            {item.sourceUrl && <div className="mt-2 text-[10px] text-[var(--muted)] truncate">{item.sourceUrl}</div>}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button className="text-[11px] text-[var(--muted)] hover:text-[var(--text)]" onClick={() => setExpanded((v) => !v)}>{expanded ? 'Show less' : 'Show more'}</button>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" title="Move up" onClick={onMoveUp}><ChevronUp size={14} /></Button>
            <Button variant="ghost" size="icon" title="Move down" onClick={onMoveDown}><ChevronDown size={14} /></Button>
            <Button variant="ghost" size="icon" title="Copy" onClick={onCopy}><Copy size={14} /></Button>
            <Button variant="ghost" size="icon" title="Delete" onClick={onDelete}><Trash2 size={14} /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AttachmentChip({ attachmentId, filename, mimeType, size }: { attachmentId: string; filename: string; mimeType: string; size: number }) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!mimeType.startsWith('image/')) return;
    let url: string | null = null;
    void getAttachment(attachmentId).then((att) => { if (att) { url = URL.createObjectURL(att.blob); setPreviewUrl(url); } });
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [attachmentId, mimeType]);
  const onDownload = async () => {
    const att = await getAttachment(attachmentId);
    if (!att) return;
    const url = URL.createObjectURL(att.blob);
    const a = document.createElement('a');
    a.href = url; a.download = att.filename; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };
  const Icon = mimeType.startsWith('image/') ? ImageIcon : mimeType === 'application/pdf' ? FileText : FileUp;
  return (
    <button onClick={() => void onDownload()} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[10px] hover:bg-[var(--bg)] max-w-full" title="Download attachment">
      {previewUrl && <img src={previewUrl} alt="" className="h-7 w-7 rounded object-cover" />}
      <Icon size={12} className="shrink-0" />
      <span className="truncate max-w-[160px]">{filename}</span>
      <span className="text-[var(--muted)] shrink-0">{formatBytes(size)}</span>
      <Download size={11} className="shrink-0 text-[var(--muted)]" />
    </button>
  );
}


