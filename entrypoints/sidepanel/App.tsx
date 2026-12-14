import { saveScreenshot } from '@/services/screenshot.service';
import { saveClipboard, savePastedText } from '@/services/clipboard.service';
import { getActiveTab, sendMessageToTab } from '@/services/messaging.service';
import { useEffect, useMemo, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { X, RotateCcw } from 'lucide-react';
import {
  BrandMark,
  BrandWordmark,
  AppShell,
  Header,
  TransferFooter,
  CollectionSelector,
  CollectionCreateDialog,
  QuickCapture,
  NoteEditor,
  ItemList,
  ItemToolbar,
  SettingsPanel,
  useToast,
  Button,
} from '@/components';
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

const THEME_KEY = 'cliprelay_theme';

const RESTRICTED_SCHEMES = ['chrome:', 'chrome-extension:', 'edge:', 'about:', 'moz-extension:', 'brave:', 'vivaldi:'];
function isRestrictedPage(url?: string): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return RESTRICTED_SCHEMES.includes(u.protocol);
  } catch {
    return false;
  }
}

function useTheme() {
  const [dark, setDark] = useState(false);
  const [system, setSystem] = useState<'light' | 'dark' | 'system'>('system');

  useEffect(() => {
    browser.storage.local.get(THEME_KEY).then((v) => {
      const theme = (v[THEME_KEY] as 'light' | 'dark' | 'system') || 'system';
      setSystem(theme);
      const d = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
      setDark(d);
      document.documentElement.classList.toggle('dark', d);
    }).catch(() => {});
  }, []);

  const toggle = async () => {
    const themes: Array<'light' | 'dark' | 'system'> = ['light', 'dark', 'system'];
    const currentIdx = themes.indexOf(system);
    const next = themes[(currentIdx + 1) % themes.length] ?? 'system';
    setSystem(next);
    const d = next === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : next === 'dark';
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    await browser.storage.local.set({ [THEME_KEY]: next });
  };

  const setTheme = async (theme: 'light' | 'dark' | 'system') => {
    setSystem(theme);
    const d = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    await browser.storage.local.set({ [THEME_KEY]: theme });
  };

  return { dark, system, setTheme, toggle };
}

export default function App() {
  const { dark, system, setTheme, toggle } = useTheme();
  const { showToast } = useToast();
  const store = useAppStore();
  const transfer = useTransferStore();
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [platform, setPlatform] = useState<{
    label: string;
    platform: string;
    canInsertText: boolean;
    canAttachFiles: boolean;
    contentScriptConnected: boolean;
    url?: string;
    tabId?: number;
    error?: string;
    isRestricted?: boolean;
  } | null>(null);
  const platformRequestRef = useRef(0);
  const [capturing, setCapturing] = useState(false);
  const [note, setNote] = useState('');
  const [noteExpanded, setNoteExpanded] = useState(false);
  const [pendingCapture, setPendingCapture] = useState<CapturePayload | null>(null);
  const [storage, setStorage] = useState<{ bytes: number; collections: number; items: number; attachments: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pendingAttachmentSelected, setPendingAttachmentSelected] = useState<Record<number, boolean>>({});
  const [manualDestMode, setManualDestMode] = useState(false);
  const [manualDestError, setManualDestError] = useState<string | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedCollection = useMemo(() => store.collections.find((c) => c.id === store.selectedCollectionId) ?? null, [store.collections, store.selectedCollectionId]);
  const transferIds = getSelectedItemIds(store.items.map((i) => i.id), transfer.selectedItemIds);

  async function refreshCollections(selectId?: string) {
    store.setLoadingCollections(true);
    try {
      const cols = await listCollections();
      store.setCollections(cols);
      const remembered = await browser.storage.local.get('cliprelay_selected_collection');
      const preferred = selectId ?? store.selectedCollectionId ?? remembered.cliprelay_selected_collection;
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
      console.debug('[ClipRelay] platform', { url: info.url, platform: info.platform, label: info.label, connected: info.contentScriptConnected, error: info.error });
    }
    const restricted = isRestrictedPage(info.url);
    if (info.ok) setPlatform({ label: info.label, platform: info.platform, canInsertText: info.canInsertText, canAttachFiles: info.canAttachFiles, contentScriptConnected: info.contentScriptConnected, url: info.url, tabId: info.tabId, isRestricted: restricted });
    else setPlatform({ label: info.label ?? 'Unsupported page', platform: info.platform ?? 'generic', canInsertText: false, canAttachFiles: false, contentScriptConnected: info.contentScriptConnected, url: info.url, tabId: info.tabId, error: info.error, isRestricted: restricted });
  }

  async function refreshStorage() { try { setStorage(await getStorageUsage()); } catch { /* ignore */ } }

  useEffect(() => {
    void refreshCollections();
    void refreshPlatform();
    void refreshStorage();
    browser.storage.local.get(['cliprelay_pending_capture', 'cliprelay_last_error']).then((v) => {
      if (v.cliprelay_pending_capture) setPendingCapture(v.cliprelay_pending_capture as CapturePayload);
      if (v.cliprelay_last_error) store.setError(String(v.cliprelay_last_error));
      if (v.cliprelay_pending_capture || v.cliprelay_last_error) browser.storage.local.remove(['cliprelay_pending_capture', 'cliprelay_last_error']);
    });
    const onChanged = (changes: Record<string, any>, area: string) => {
      if (area !== 'local') return;
      if (changes.cliprelay_capture_saved?.newValue) void refreshCollections(useAppStore.getState().selectedCollectionId ?? undefined);
      if (changes.cliprelay_last_error?.newValue) store.setError(String(changes.cliprelay_last_error.newValue));
      if (changes.cliprelay_pending_capture?.newValue) setPendingCapture(changes.cliprelay_pending_capture.newValue as CapturePayload);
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
  }, []);

  useEffect(() => {
    if (store.selectedCollectionId) void browser.storage.local.set({ cliprelay_selected_collection: store.selectedCollectionId });
    if (store.selectedCollectionId) void refreshItems(store.selectedCollectionId);
  }, [store.selectedCollectionId]);
  useEffect(() => { transfer.clearSelection(); }, [store.selectedCollectionId, transfer.clearSelection]);

  async function handleCreateCollection(name: string) {
    const col = await createCollection(name);
    await refreshCollections(col.id);
    showToast('Collection created.', 'success');
  }

  async function handleDeleteCollection(id: string) {
    if (!confirm('Delete this collection and all its items/attachments? This cannot be undone.')) return;
    await deleteCollection(id);
    if (store.selectedCollectionId === id) store.setSelectedCollectionId(null);
    await refreshCollections();
    showToast('Collection deleted.', 'success');
  }

  async function handleDuplicateCollection(id: string) {
    const c = await duplicateCollection(id);
    await refreshCollections(c?.id);
    showToast('Collection duplicated.', 'success');
  }

  async function handleRenameCollection(id: string, name: string) {
    await renameCollection(id, name);
    setEditingId(null);
    await refreshCollections(id);
    showToast('Collection renamed.', 'success');
  }

  async function handleAddNote() {
    if (!selectedCollection || !note.trim()) return;
    await saveCaptureToCollection(selectedCollection.id, { type: 'note', content: note, sourceUrl: platform?.url });
    setNote('');
    setNoteExpanded(false);
    await refreshCollections(selectedCollection.id);
    showToast('Note saved.', 'success');
  }

  async function handleFiles(files: FileList | File[]) {
    if (!selectedCollection) { showToast('Select a collection first.', 'error'); return; }
    const arr = Array.from(files);
    if (!arr.length) return;
    try { await saveFilesToCollection(selectedCollection.id, arr, platform?.url); }
    catch (e) { showToast(String(e), 'error'); return; }
    await refreshCollections(selectedCollection.id);
    showToast(arr.length === 1 ? 'File saved.' : `${arr.length} files saved.`, 'success');
  }

  async function handleCaptureSelection() {
    if (!selectedCollection) { showToast('Select a collection first.', 'error'); return; }
    if (platform?.isRestricted) { showToast('Webpage selection is not available on this browser page.', 'error'); return; }
    const tab = await getActiveTab();
    if (!tab?.id) { showToast('No active tab.', 'error'); return; }
    try {
      const res = await sendMessageToTab(tab.id, { type: 'CAPTURE_SELECTION' }) as any;
      if (!res?.ok || !res.capture) { showToast(res?.error || 'No selection found.', 'error'); return; }
      await saveCaptureToCollection(selectedCollection.id, res.capture);
      await refreshCollections(selectedCollection.id);
      showToast('Selection saved.', 'success');
    } catch (e) { showToast(e instanceof Error ? e.message : 'Capture failed. Reload the page and try again.', 'error'); }
  }

  async function handleScreenshot() {
    if (!selectedCollection || capturing) return;
    setCapturing(true);
    try {
      await saveScreenshot(selectedCollection.id);
      await refreshCollections(selectedCollection.id);
      showToast('Screenshot saved as PNG.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Screenshot capture failed.', 'error'); }
    finally { setCapturing(false); }
  }

  async function handlePasteContent() {
    if (!selectedCollection) return;
    try {
      if (navigator.clipboard.read) await saveClipboard(selectedCollection.id, await navigator.clipboard.read());
      else await savePastedText(selectedCollection.id, '', await navigator.clipboard.readText());
      await refreshCollections(selectedCollection.id);
      showToast('Readable clipboard content saved.', 'success');
    } catch { showToast('Clipboard access was unavailable. Paste into the note box, or use Add files.', 'error'); }
  }

  async function handleSavePending() {
    if (!pendingCapture || !selectedCollection) { showToast('Select a collection to save the pending capture.', 'error'); return; }
    const unavailable = (pendingCapture.attachments || []).filter((a) => a.status === 'unavailable' || !a.dataBase64);
    if ((pendingCapture.type === 'image' || pendingCapture.type === 'file') && !(pendingCapture.attachments || []).some((a) => a.dataBase64)) {
      showToast('Original bytes were unavailable. Use Add files after downloading the file/image.', 'error'); return;
    }
    const attachments = (pendingCapture.attachments || []).filter((_, index) => pendingAttachmentSelected[index] !== false && !!_.dataBase64);
    const capture = { ...pendingCapture, attachments: attachments.length ? attachments : undefined };
    await saveCaptureToCollection(selectedCollection.id, capture);
    await browser.storage.local.remove('cliprelay_pending_capture');
    setPendingCapture(null);
    setPendingAttachmentSelected({});
    await refreshCollections(selectedCollection.id);
    showToast(unavailable.length ? `Content saved. ${unavailable.length} attachment(s) were unavailable.` : 'Captured content saved.', 'success');
  }

  async function startManualDestinationSelection() {
    if (!platform?.tabId) { showToast('No active tab for destination selection.', 'error'); return; }
    setManualDestMode(true);
    setManualDestError(null);
    try {
      const res = await sendMessageToTab(platform.tabId, { type: 'START_MANUAL_DESTINATION_SELECTION' });
      if (!res?.ok) {
        setManualDestError(res?.error || 'Failed to start destination selection. Reload the page and try again.');
        setManualDestMode(false);
      } else {
        showToast('Click a writable field on the page. Press Escape to cancel.', 'info');
      }
    } catch (e) {
      setManualDestError(e instanceof Error ? e.message : 'Failed to start destination selection.');
      setManualDestMode(false);
    }
  }

  async function cancelManualDestinationSelection() {
    if (!platform?.tabId) return;
    setManualDestMode(false);
    setManualDestError(null);
    try {
      await sendMessageToTab(platform.tabId, { type: 'CANCEL_MANUAL_DESTINATION_SELECTION' });
    } catch { /* ignore */ }
  }

  function buildTransferPreview() {
    const ids = new Set(transferIds);
    const selected = store.items.filter((i) => ids.has(i.id));
    const byItem = new Map<string, { filename: string; mimeType: string; size: number }[]>();
    for (const it of selected) byItem.set(it.id, it.attachments.map((a) => ({ filename: a.filename, mimeType: a.mimeType, size: a.size })));
    const text = formatTransferText(selected as any, byItem, transfer.format, transfer.formatOptions);
    const attachments = selected.flatMap((i) => i.attachments.map((a) => ({ name: a.filename, size: a.size })));
    return { text, attachments, itemCount: selected.length };
  }

  async function handleTransfer() {
    if (!selectedCollection) return;
    if (!transferIds.length) { showToast('No items selected for transfer.', 'error'); return; }
    if (platform?.isRestricted) { showToast('Direct transfer is not available on this browser page.', 'error'); return; }
    await refreshPlatform();
    const live = await getActivePlatformInfo();
    if (!live.ok || (!live.canInsertText && !live.canAttachFiles)) { showToast(live.error || 'No supported destination editor or file input detected.', 'error'); return; }
    if (platform?.url && live.url && platform.url !== live.url && !confirm(`Destination changed to ${live.label} (${hostFromUrl(live.url)}). Transfer there?`)) return;
    const preview = buildTransferPreview();
    const hasText = preview.text.trim().length > 0;
    const hasAttachments = preview.attachments.length > 0;
    if (!hasText && !hasAttachments) { showToast('Nothing to transfer.', 'error'); return; }
    if (transfer.mode === 'replace' && !confirm(`Replace the current content in ${live.label}? This cannot be undone.`)) return;
    transfer.setIsTransferring(true);
    transfer.setLastResult(null);
    try {
      const res = await transferCollectionToActiveTab({ itemIds: transferIds, mode: transfer.mode, format: transfer.format, formatOptions: transfer.formatOptions, expectedTabId: live.tabId, expectedUrl: live.url });
      const attachmentSuccesses = res.attachments.filter((a) => a.ok).length;
      const partial = !res.ok && (res.textInserted || attachmentSuccesses > 0);
      const msg = res.ok
        ? `Transferred ${hasText ? 'text' : 'attachments'}${res.attachments.length ? ` (${attachmentSuccesses}/${res.attachments.length} attachment insertions attempted; upload unverified)` : ''}. Review before sending.`
        : partial
          ? `Partially transferred: ${res.textInserted ? 'text inserted' : 'text not inserted'}; ${attachmentSuccesses}/${res.attachments.length} attachment insertions attempted; upload unverified. ${res.error || ''}`
          : (res.error || 'Transfer failed.');
      transfer.setLastResult(msg);
      if (!res.ok) { showToast(msg, 'error'); if (res.warnings.length) showToast(res.warnings.join(' '), 'warning'); }
      else showToast(msg, 'success');
    } finally {
      transfer.setIsTransferring(false);
      void refreshPlatform();
    }
  }

  async function handleCopyItem(text: string) {
    await navigator.clipboard.writeText(text);
    showToast('Copied to clipboard.', 'success');
  }

  async function handleDeleteItem(id: string) {
    if (!confirm('Remove this item?')) return;
    await deleteItem(id);
    if (selectedCollection) await refreshCollections(selectedCollection.id);
    showToast('Item deleted.', 'success');
  }

  async function handleMove(itemId: string, dir: -1 | 1) {
    await moveItem(itemId, dir);
    if (selectedCollection) await refreshItems(selectedCollection.id);
  }

  async function handleClearAll() {
    if (!confirm('Clear all ClipRelay local data? This cannot be undone.')) return;
    await clearAllData();
    store.setSelectedCollectionId(null);
    await refreshCollections();
    await refreshStorage();
    showToast('All local data cleared.', 'success');
  }

  // Status indicator for restricted/normal pages
  const statusIndicator = platform?.isRestricted ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)]" />
      <span>Browser page · Limited access</span>
    </span>
  ) : platform?.contentScriptConnected ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-success)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-success)]" />
      <span>{platform.label} · Ready</span>
    </span>
  ) : platform?.tabId ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-warning)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-warning)]" />
      <span>{platform?.label ?? 'Unsupported page'} · Reconnect required</span>
      <Button variant="ghost" size="icon" title="Reconnect content script" onClick={async () => {
        try {
          await browser.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: platform.tabId } });
          void refreshPlatform();
        } catch { /* ignore */ }
      }}>
        <RotateCcw size={12} />
      </Button>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)]" />
      <span>Detecting site…</span>
    </span>
  );

  const header = (
    <Header
      platform={platform}
      theme={system}
      onThemeToggle={toggle}
      onSettingsOpen={() => setSettingsOpen(true)}
      onRefresh={() => { void refreshPlatform(); void refreshCollections(); void refreshStorage(); }}
      onReconnect={platform?.tabId ? async () => {
        try {
          await browser.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: platform.tabId } });
          void refreshPlatform();
        } catch { /* ignore */ }
      } : undefined}
    />
  );

  const captureActions = {
    onSaveSelection: handleCaptureSelection,
    onScreenshot: handleScreenshot,
    onAddFiles: () => fileInputRef.current?.click(),
    onPasteContent: handlePasteContent,
    onFileInputClick: () => fileInputRef.current?.click(),
    disabled: {
      saveSelection: platform?.isRestricted,
    },
    titles: {
      saveSelection: platform?.isRestricted ? 'Not available on browser pages' : '',
    },
    capturing,
    fileInputRef,
  };

  const noteEditor = {
    value: note,
    onChange: setNote,
    onSave: handleAddNote,
    onCancel: () => { setNote(''); setNoteExpanded(false); },
    onPaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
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
          showToast('Pasted content saved.', 'success');
        })().catch((e) => showToast(String(e), 'error'));
      }
    },
    placeholder: 'Add a note or paste content...',
    disabled: !selectedCollection,
    expanded: noteExpanded,
    onToggle: () => setNoteExpanded((v) => !v),
  };

  const itemList = {
    items: store.items.map(item => ({
      ...item,
      attachments: item.attachments || [],
    })),
    selectedIds: new Set(transferIds),
    onToggle: (id: string) => transfer.toggleItem(id),
    onCopy: handleCopyItem,
    onDelete: handleDeleteItem,
    onMoveUp: (id: string) => handleMove(id, -1),
    onMoveDown: (id: string) => handleMove(id, 1),
    loading: store.loadingItems,
    emptyMessage: 'This collection is empty',
  };

  const itemToolbar = {
    totalItems: store.items.length,
    selectedCount: transferIds.length,
    onSelectAll: () => transfer.selectAll(store.items.map((i) => i.id)),
    onDeselectAll: () => transfer.deselectAll(),
    onDeleteAll: async () => {
      if (!selectedCollection) return;
      const count = store.items.length;
      if (count === 0) return;
      if (!confirm(`Delete all ${count} items from "${selectedCollection.name}"? This action cannot be undone.`)) return;
      await deleteAllItemsInCollection(selectedCollection.id);
      transfer.clearSelection();
      await refreshCollections(selectedCollection.id);
      showToast(`Deleted ${count} item${count === 1 ? '' : 's'}.`, 'success');
    },
    showActions: store.items.length > 0,
  };

  const transferFooter = selectedCollection ? {
    selectedCount: transferIds.length,
    platformLabel: platform?.label || 'page',
    mode: transfer.mode,
    onModeChange: transfer.setMode,
    isTransferring: transfer.isTransferring,
    canTransfer: !!(platform?.canInsertText || platform?.canAttachFiles),
    isRestricted: platform?.isRestricted ?? false,
    noDestination: !platform?.isRestricted && !platform?.canInsertText && !platform?.canAttachFiles,
    manualDestMode,
    manualDestError,
    onTransfer: handleTransfer,
    onCopySelectedText: () => handleCopyItem(buildTransferPreview().text),
    onManualDestSelect: startManualDestinationSelection,
    onCancelManualDest: cancelManualDestinationSelection,
    transferResult: transfer.lastResult ?? undefined,
  } : null;

  return (
    <AppShell>
      {header}
      <main className="flex-1 min-h-0 overflow-auto p-3 space-y-3 pb-0">
        {store.error && (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)] px-3 py-2 text-xs flex items-start justify-between gap-2 animate-slide-in-from-top">
            <span>{store.error}</span>
            <button onClick={() => store.setError(null)} className="shrink-0 p-0.5" aria-label="Dismiss"><X size={14} /></button>
          </div>
        )}
        {store.notice && (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-success)] bg-[var(--color-success-soft)] text-[var(--color-success)] px-3 py-2 text-xs flex items-start justify-between gap-2 animate-slide-in-from-top">
            <span>{store.notice}</span>
            <button onClick={() => store.setNotice(null)} className="shrink-0 p-0.5" aria-label="Dismiss"><X size={14} /></button>
          </div>
        )}

        {pendingCapture && (
          <div className="rounded-[var(--radius-lg)] border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] p-3 animate-slide-in-from-top">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-sm font-medium">Pending capture</div>
              <button onClick={() => setPendingCapture(null)} className="p-1 rounded-[var(--radius-md)] text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:bg-[var(--color-surface-elevated)]" aria-label="Dismiss"><X size={14} /></button>
            </div>
            <div className="text-xs text-[var(--color-text-secondary)] mb-2 line-clamp-3 break-words">{pendingCapture.content.slice(0, 240) || pendingCapture.type}</div>
            {!!pendingCapture.attachments?.length && (
              <div className="space-y-1 mb-2">
                <div className="text-[11px] font-medium">Attachments to review</div>
                {pendingCapture.attachments.map((a, index) => (
                  <label key={`${a.filename}-${index}`} className="flex items-start gap-2 text-[11px] cursor-pointer">
                    <input type="checkbox" checked={pendingAttachmentSelected[index] !== false && !!a.dataBase64} disabled={!a.dataBase64} onChange={(e) => setPendingAttachmentSelected((prev) => ({ ...prev, [index]: e.target.checked }))} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block truncate">{a.filename} · {formatBytes(a.size)}</span>
                      <span className={a.dataBase64 ? 'text-[var(--color-success)]' : 'text-[var(--color-warning)]'}>{a.dataBase64 ? 'Original bytes captured' : (a.note || 'Original bytes unavailable; use manual upload.')}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleSavePending} disabled={!selectedCollection}>Save to selected collection</Button>
              {!selectedCollection && <span className="text-[11px] text-[var(--color-text-secondary)]">Select a collection first.</span>}
            </div>
          </div>
        )}

        {settingsOpen && (
          <SettingsPanel
            storage={storage}
            onClose={() => setSettingsOpen(false)}
            onClearAll={handleClearAll}
            theme={{ dark, system, setTheme }}
          />
        )}

        {/* Collection Bar */}
        <CollectionSelector
          collections={store.collections}
          selectedCollectionId={store.selectedCollectionId}
          onSelect={store.setSelectedCollectionId}
          onCreate={() => setShowCreateDialog(true)}
          onRename={handleRenameCollection}
          onDuplicate={handleDuplicateCollection}
          onDelete={handleDeleteCollection}
          loading={store.loadingCollections}
          searchValue={store.search}
          onSearchChange={store.setSearch}
        />

        {/* Quick Capture */}
        <QuickCapture {...captureActions} />
        {platform?.isRestricted && (
          <div className="text-xs text-[var(--color-text-secondary)] mt-2">
            Webpage selection and direct transfer are unavailable on this browser page. Local file uploads, notes, and clipboard paste still work.
          </div>
        )}
        {!platform?.isRestricted && !platform?.contentScriptConnected && (
          <div className="text-xs text-[var(--color-warning)] mt-2">{platform?.error || 'Page access is unavailable. Check ClipRelay site access in Chrome.'}</div>
        )}

        {/* Quick Note */}
        <NoteEditor {...noteEditor} />

        {/* Saved Items */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2 flex-shrink-0">
            <div className="text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">Items</div>
            <ItemToolbar {...itemToolbar} />
          </div>
          <ItemList {...itemList} />
        </div>
      </main>

      {transferFooter && <TransferFooter {...transferFooter} />}

      <CollectionCreateDialog
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        onCreate={handleCreateCollection}
        loading={store.loadingCollections}
      />
    </AppShell>
  );
}