import { saveScreenshot } from '@/services/screenshot.service';
import { saveClipboard, savePastedText } from '@/services/clipboard.service';
import { getActiveTab, sendMessageToTab } from '@/services/messaging.service';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { browser } from 'wxt/browser';
import { FolderPlus, X } from 'lucide-react';
import { AppShell, Header, TransferFooter, CollectionSelector, CollectionCreateDialog, QuickCapture, NoteEditor, ItemList, ItemToolbar, SettingsPanel, Button } from '@/components';
import { useToast } from '@/components/ui/Toast';
import { useAppStore } from '@/stores/app.store';
import { getSelectedItemIds, useTransferStore } from '@/stores/transfer.store';
import { clearPendingCapture, createCollection, deleteCollection, duplicateCollection, getPendingCapture, isEncryptedStorageEnabled, listCollections, listItems, renameCollection, deleteItem, getStorageUsage, clearAllData, moveItem, deleteAllItemsInCollection } from '@/database';
import { saveCaptureToCollection, saveDroppedTransferToCollection, saveFilesToCollection } from '@/services/capture.service';
import { getActivePlatformInfo, transferCollectionToActiveTab, formatTransferText } from '@/services';
import type { CapturePayload } from '@/types';
import { dataBase64ToBlob, formatBytes, hostFromUrl } from '@/utils';
import type { DroppedUrlCandidate } from '@/services/drop-capture';
import { hasDroppedFileOrAsset } from '@/services/drop-capture';
import { getPrivacyConsent, hasCurrentPrivacyConsent, PRIVACY_CONSENT_VERSION } from '@/services/privacy-consent';
import { getAttachmentRetentionEnabled, setAttachmentRetentionEnabled } from '@/services/composer-attachment-retention';
import type { PrivacyConsentState } from '@/types';

const THEME_KEY = 'cliprelay_theme';
const RESTRICTED_SCHEMES = ['chrome:', 'chrome-search:', 'chrome-extension:', 'edge:', 'about:', 'moz-extension:', 'brave:', 'vivaldi:'];
function isRestrictedPage(url?: string): boolean { if (!url) return false; try { return RESTRICTED_SCHEMES.includes(new URL(url).protocol); } catch { return false; } }

function useTheme() {
  const [dark, setDark] = useState(false);
  const [system, setSystem] = useState<'light' | 'dark' | 'system'>('system');
  const apply = (theme: 'light' | 'dark' | 'system') => {
    const d = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
    setSystem(theme); setDark(d); document.documentElement.classList.toggle('dark', d);
  };
  useEffect(() => { browser.storage.local.get(THEME_KEY).then((v) => apply(((v[THEME_KEY] as any) || 'system'))).catch(() => {}); }, []);
  const toggle = async () => { const next = system === 'light' ? 'dark' : system === 'dark' ? 'system' : 'light'; apply(next); await browser.storage.local.set({ [THEME_KEY]: next }); };
  const setTheme = async (theme: 'light' | 'dark' | 'system') => { apply(theme); await browser.storage.local.set({ [THEME_KEY]: theme }); };
  return { dark, system, setTheme, toggle };
}

export default function App() {
  const { dark, system, setTheme, toggle } = useTheme();
  const { showToast } = useToast();
  const store = useAppStore();
  const transfer = useTransferStore();
  const [platform, setPlatform] = useState<{ label: string; platform: string; canInsertText: boolean; canAttachFiles: boolean; contentScriptConnected: boolean; url?: string; tabId?: number; error?: string; isRestricted?: boolean; } | null>(null);
  const platformRequestRef = useRef(0);
  const [capturing, setCapturing] = useState(false);
  const [note, setNote] = useState('');
  const [noteExpanded, setNoteExpanded] = useState(false);
  const [pendingCapture, setPendingCapture] = useState<CapturePayload | null>(null);
  const [storage, setStorage] = useState<{ bytes: number; collections: number; items: number; attachments: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingAttachmentSelected, setPendingAttachmentSelected] = useState<Record<number, boolean>>({});
  const [manualDestMode, setManualDestMode] = useState(false);
  const [manualDestError, setManualDestError] = useState<string | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [privacyConsent, setPrivacyConsentState] = useState<PrivacyConsentState | null | undefined>(undefined);
  const [attachmentRetentionEnabled, setAttachmentRetentionEnabledState] = useState(false);
  const [privacySummaryOpen, setPrivacySummaryOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const dropDepthRef = useRef(0);
  const dropBusyRef = useRef(false);

  const selectedCollection = useMemo(() => store.collections.find((c) => c.id === store.selectedCollectionId) ?? null, [store.collections, store.selectedCollectionId]);
  const transferIds = getSelectedItemIds(store.items.map((i) => i.id), transfer.selectedItemIds);

  async function refreshCollections(selectId?: string) {
    store.setLoadingCollections(true);
    try {
      const cols = await listCollections();
      store.setCollections(cols);
      const remembered = await browser.storage.local.get('cliprelay_selected_collection');
      const preferred = selectId ?? store.selectedCollectionId ?? (remembered.cliprelay_selected_collection as string | undefined);
      const nextId = cols.some((c) => c.id === preferred) ? String(preferred) : cols[0]?.id ?? null;
      const previousId = store.selectedCollectionId;
      store.setSelectedCollectionId(nextId);
      // Changing the selected ID triggers the dedicated item-loading effect.
      // Only load here when a refresh keeps the same collection selected; this
      // avoids two identical IndexedDB reads during startup and capture refresh.
      if (!nextId) store.setItems([]);
      else if (nextId === previousId) await refreshItems(nextId);
    } catch (e) { store.setError(e instanceof Error ? e.message : 'Failed to load collections.'); }
    finally { store.setLoadingCollections(false); }
  }
  async function refreshItems(collectionId: string) { store.setLoadingItems(true); try { store.setItems(await listItems(collectionId)); } catch (e) { store.setError(e instanceof Error ? e.message : 'Failed to load items.'); } finally { store.setLoadingItems(false); } }
  async function refreshPlatform() {
    if (!hasCurrentPrivacyConsent(privacyConsent ?? null)) return;
    const req = ++platformRequestRef.current;
    const info = await getActivePlatformInfo();
    if (req !== platformRequestRef.current) return;
    const restricted = isRestrictedPage(info.url);
    if (info.ok) setPlatform({ label: info.label, platform: info.platform, canInsertText: info.canInsertText, canAttachFiles: info.canAttachFiles, contentScriptConnected: info.contentScriptConnected, url: info.url, tabId: info.tabId, isRestricted: restricted });
    else setPlatform({ label: info.label ?? 'Unsupported page', platform: info.platform ?? 'generic', canInsertText: false, canAttachFiles: false, contentScriptConnected: info.contentScriptConnected, url: info.url, tabId: info.tabId, error: info.error, isRestricted: restricted });
  }
  async function refreshStorage() { try { setStorage(await getStorageUsage()); } catch { /* ignore */ } }

  async function updatePrivacyConsent(decision: 'accepted' | 'declined') {
    try {
      const result = await browser.runtime.sendMessage({ type: 'SET_PRIVACY_CONSENT', payload: { decision } }) as { ok?: boolean; state?: PrivacyConsentState; error?: string };
      if (!result?.ok || !result.state) throw new Error(result?.error || 'Could not save the privacy decision.');
      setPrivacyConsentState(result.state);
      setPrivacySummaryOpen(false);
      if (decision === 'declined') {
        await setAttachmentRetentionEnabled(false);
        setAttachmentRetentionEnabledState(false);
        setSettingsOpen(false);
        setPlatform(null);
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not save the privacy decision.', 'error');
    }
  }

  useEffect(() => {
    let mounted = true;
    void getPrivacyConsent().then((state) => { if (mounted) setPrivacyConsentState(state); });
    void getAttachmentRetentionEnabled().then((enabled) => { if (mounted) setAttachmentRetentionEnabledState(enabled); });
    return () => { mounted = false; };
  }, []);

  async function handleAttachmentRetentionChange(enabled: boolean) {
    if (enabled && !hasCurrentPrivacyConsent(privacyConsent ?? null)) {
      showToast('Privacy consent is required before retaining composer attachments.', 'error');
      return;
    }
    setAttachmentRetentionEnabledState(enabled);
    try {
      await setAttachmentRetentionEnabled(enabled);
      const activeTab = await getActiveTab();
      if (activeTab?.id) {
        await browser.tabs.sendMessage(activeTab.id, { type: 'ATTACHMENT_RETENTION_UPDATED', enabled }).catch(() => {});
      }
    } catch (error) {
      setAttachmentRetentionEnabledState(!enabled);
      showToast(error instanceof Error ? error.message : 'Could not update composer retention.', 'error');
    }
  }

  useEffect(() => {
    if (!hasCurrentPrivacyConsent(privacyConsent ?? null)) return;
    void refreshCollections();
    void refreshPlatform();
    void refreshStorage();
    const pendingPromise: Promise<{ cliprelay_pending_capture?: unknown; cliprelay_last_error?: unknown }> = getPendingCapture().then((capture) => ({ cliprelay_pending_capture: capture })).then(async (pending) => ({ ...pending, ...(await browser.storage.local.get('cliprelay_last_error')) }));
    pendingPromise.then((v) => {
      if (v.cliprelay_pending_capture) setPendingCapture(v.cliprelay_pending_capture as CapturePayload);
      if (v.cliprelay_last_error) store.setError(String(v.cliprelay_last_error));
      if (v.cliprelay_pending_capture) void clearPendingCapture();
      if (v.cliprelay_pending_capture || v.cliprelay_last_error) void browser.storage.local.remove(['cliprelay_pending_capture', 'cliprelay_last_error']);
    }).catch(() => {});
    const onChanged = (changes: Record<string, any>, area: string) => {
      if (area !== 'local') return;
      if (changes.cliprelay_capture_saved?.newValue) void refreshCollections(useAppStore.getState().selectedCollectionId ?? undefined);
      if (changes.cliprelay_last_error?.newValue) store.setError(String(changes.cliprelay_last_error.newValue));
      if (changes.cliprelay_pending_capture?.newValue) setPendingCapture(changes.cliprelay_pending_capture.newValue as CapturePayload);
    };
    const onFocus = () => { void refreshPlatform(); };
    const onActivated = () => { void refreshPlatform(); };
    const onUpdated = (_tabId: number, changeInfo: { status?: string; url?: string }) => { if (changeInfo.status === 'complete' || changeInfo.url) void refreshPlatform(); };
    browser.storage.onChanged.addListener(onChanged);
    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => { browser.storage.onChanged.removeListener(onChanged); browser.tabs.onActivated.removeListener(onActivated); browser.tabs.onUpdated.removeListener(onUpdated); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, [privacyConsent]);

  useEffect(() => { if (store.selectedCollectionId) void browser.storage.local.set({ cliprelay_selected_collection: store.selectedCollectionId }); }, [store.selectedCollectionId]);
  useEffect(() => { if (store.selectedCollectionId) void refreshItems(store.selectedCollectionId); }, [store.selectedCollectionId]);
  useEffect(() => { transfer.clearSelection(); }, [store.selectedCollectionId, transfer.clearSelection]);

  async function handleCreateCollection(name: string) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Collection name is required.');
    const col = await createCollection(trimmed);
    await refreshCollections(col.id);
    showToast('Collection created.', 'success');
  }
  async function handleDeleteCollection(id: string) {
    const col = store.collections.find((c) => c.id === id);
    if (!confirm(`Delete "${col?.name ?? 'this collection'}" and all its items? This cannot be undone.`)) return;
    await deleteCollection(id);
    if (store.selectedCollectionId === id) store.setSelectedCollectionId(null);
    await refreshCollections();
    showToast('Collection deleted.', 'success');
  }
  async function handleDuplicateCollection(id: string) { const c = await duplicateCollection(id); await refreshCollections(c?.id); showToast('Collection duplicated.', 'success'); }
  async function handleRenameCollection(id: string, name: string) { await renameCollection(id, name); await refreshCollections(id); showToast('Collection renamed.', 'success'); }

  async function handleAddNote() {
    if (!selectedCollection || !note.trim()) return;
    await saveCaptureToCollection(selectedCollection.id, { type: 'note', content: note, sourceUrl: platform?.url });
    setNote(''); setNoteExpanded(false); await refreshCollections(selectedCollection.id); showToast('Note saved.', 'success');
  }
  async function handleFiles(files: FileList | File[]) {
    if (!selectedCollection) { showToast('Create or select a collection first.', 'error'); return; }
    const arr = Array.from(files); if (!arr.length) return;
    try { await saveFilesToCollection(selectedCollection.id, arr, platform?.url); } catch (e) { showToast(e instanceof Error ? e.message : 'Could not save files.', 'error'); return; }
    await refreshCollections(selectedCollection.id); showToast(arr.length === 1 ? 'File saved.' : `${arr.length} files saved.`, 'success');
  }
  async function handleSavePrompt() {
    if (!selectedCollection) { showToast('Create or select a collection first.', 'error'); return; }
    if (platform?.isRestricted) { showToast('Prompt capture is not available on this browser page.', 'error'); return; }
    const tab = await getActiveTab();
    if (!tab?.id) { showToast('No active tab.', 'error'); return; }
    try {
      const result = await sendMessageToTab(tab.id, { type: 'CAPTURE_PROMPT' }) as { ok?: boolean; capture?: CapturePayload; unavailable?: Array<{ filename?: string; reason: string }>; error?: string };
      if (!result?.ok || !result.capture) { showToast(result?.error || 'No active composer was found.', 'error'); return; }
      await saveCaptureToCollection(selectedCollection.id, result.capture);
      await refreshCollections(selectedCollection.id);
      const unavailable = result.unavailable?.length || 0;
      showToast(unavailable ? `Prompt saved. ${unavailable} attachment${unavailable === 1 ? '' : 's'} could not be recovered.` : 'Prompt saved.', unavailable ? 'error' : 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Prompt capture failed. Reload the page and try again.', 'error'); }
  }
  function resetDropState() { dropDepthRef.current = 0; setDropActive(false); }
  function handleDragEnter(event: DragEvent<HTMLElement>) {
    if (!hasDroppedFileOrAsset(event.dataTransfer)) return;
    event.preventDefault();
    dropDepthRef.current++;
    setDropActive(true);
  }
  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!hasDroppedFileOrAsset(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropActive(true);
  }
  function handleDragLeave(event: DragEvent<HTMLElement>) {
    if (!hasDroppedFileOrAsset(event.dataTransfer)) return;
    event.preventDefault();
    dropDepthRef.current = Math.max(0, dropDepthRef.current - 1);
    if (!dropDepthRef.current) setDropActive(false);
  }
  async function resolveDroppedUrl(candidate: DroppedUrlCandidate) {
    const activeTab = await getActiveTab();
    const tabId = activeTab?.id ?? platform?.tabId;
    if (!tabId) throw new Error('The source page is no longer available. Drop the file again from the page.');
    const response = await sendMessageToTab(tabId, { type: 'FETCH_ASSET_BYTES', payload: { url: candidate.url } });
    if (!response?.ok || !response.dataBase64) throw new Error(response?.error || 'Original attachment bytes were not accessible.');
    const mimeType = response.mimeType || 'application/octet-stream';
    if (mimeType.toLowerCase().includes('text/html')) throw new Error('The dropped link returned a webpage, not original file bytes.');
    const blob = dataBase64ToBlob(response.dataBase64, mimeType);
    const filename = (response.filename || candidate.filename || 'dropped-file').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    return { file: new File([blob], filename, { type: mimeType }), sourceUrl: candidate.url };
  }
  async function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    resetDropState();
    if (dropBusyRef.current) return;
    if (!selectedCollection) { showToast('Create or select a collection first.', 'error'); return; }
    dropBusyRef.current = true;
    try {
      const result = await saveDroppedTransferToCollection(selectedCollection.id, event.dataTransfer, resolveDroppedUrl, platform?.url, platform?.platform || 'generic');
      await refreshCollections(selectedCollection.id);
      const savedLabel = `${result.saved} file${result.saved === 1 ? '' : 's'} saved.`;
      const skippedLabel = result.skippedDuplicates ? ` ${result.skippedDuplicates} duplicate${result.skippedDuplicates === 1 ? '' : 's'} skipped.` : '';
      const failedLabel = result.failed.length || result.inaccessible.length ? ` ${result.failed.length + result.inaccessible.length} item${result.failed.length + result.inaccessible.length === 1 ? '' : 's'} could not be captured.` : '';
      showToast(`${savedLabel}${skippedLabel}${failedLabel}`, result.failed.length || result.inaccessible.length ? 'error' : 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not capture the dropped file.', 'error');
    } finally {
      dropBusyRef.current = false;
    }
  }
  async function handleCaptureSelection() {
    if (!selectedCollection) { showToast('Create or select a collection first.', 'error'); return; }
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
    if (!selectedCollection || capturing) { if (!selectedCollection) showToast('Create or select a collection first.', 'error'); return; }
    if (platform?.isRestricted) { showToast('Screenshots are not available on this browser page.', 'error'); return; }
    setCapturing(true);
    try { await saveScreenshot(selectedCollection.id); await refreshCollections(selectedCollection.id); showToast('Screenshot saved.', 'success'); }
    catch (error) { showToast(error instanceof Error ? error.message : 'Screenshot capture failed.', 'error'); }
    finally { setCapturing(false); }
  }
  async function handlePasteContent() {
    if (!selectedCollection) { showToast('Create or select a collection first.', 'error'); return; }
    try {
      if (navigator.clipboard.read) await saveClipboard(selectedCollection.id, await navigator.clipboard.read());
      else await savePastedText(selectedCollection.id, '', await navigator.clipboard.readText());
      await refreshCollections(selectedCollection.id); showToast('Clipboard content saved.', 'success');
    } catch { showToast('Clipboard access was unavailable. Use Add files or paste into a note.', 'error'); }
  }
  async function handleSavePending() {
    if (!pendingCapture || !selectedCollection) { showToast('Select a collection to save the pending capture.', 'error'); return; }
    const unavailable = (pendingCapture.attachments || []).filter((a) => a.status === 'unavailable' || !a.dataBase64);
    if ((pendingCapture.type === 'image' || pendingCapture.type === 'file') && !(pendingCapture.attachments || []).some((a) => a.dataBase64)) { showToast('Original bytes were unavailable. Use Add files.', 'error'); return; }
    const attachments = (pendingCapture.attachments || []).filter((_, index) => pendingAttachmentSelected[index] !== false && !!_.dataBase64);
    await saveCaptureToCollection(selectedCollection.id, { ...pendingCapture, attachments: attachments.length ? attachments : undefined });
    await clearPendingCapture();
    setPendingCapture(null); setPendingAttachmentSelected({});
    await refreshCollections(selectedCollection.id);
    showToast(unavailable.length ? `Saved. ${unavailable.length} attachment(s) were unavailable.` : 'Captured content saved.', 'success');
  }
  async function startManualDestinationSelection() {
    if (!platform?.tabId) { showToast('No active tab for destination selection.', 'error'); return; }
    setManualDestMode(true); setManualDestError(null);
    try {
      const res = await sendMessageToTab(platform.tabId, { type: 'START_MANUAL_DESTINATION_SELECTION' });
      if (!res?.ok) { setManualDestError(res?.error || 'Failed to start destination selection.'); setManualDestMode(false); }
      else showToast('Click a writable field on the page. Press Escape to cancel.', 'info');
    } catch (e) { setManualDestError(e instanceof Error ? e.message : 'Failed to start destination selection.'); setManualDestMode(false); }
  }
  async function cancelManualDestinationSelection() { if (!platform?.tabId) return; setManualDestMode(false); setManualDestError(null); try { await sendMessageToTab(platform.tabId, { type: 'CANCEL_MANUAL_DESTINATION_SELECTION' }); } catch { /* ignore */ } }

  function buildTransferPreview() {
    const ids = new Set(transferIds);
    const selected = store.items.filter((i) => ids.has(i.id));
    const byItem = new Map<string, { filename: string; mimeType: string; size: number }[]>();
    for (const it of selected) byItem.set(it.id, it.attachments.map((a) => ({ filename: a.filename, mimeType: a.mimeType, size: a.size })));
    return { text: formatTransferText(selected as any, byItem, transfer.format, transfer.formatOptions), attachments: selected.flatMap((i) => i.attachments.map((a) => ({ name: a.filename, size: a.size }))), itemCount: selected.length };
  }
  async function handleTransfer() {
    if (!selectedCollection) return;
    if (!transferIds.length) { showToast('No items selected for transfer.', 'error'); return; }
    if (platform?.isRestricted) { showToast('Direct transfer is not available on this browser page.', 'error'); return; }
    await refreshPlatform();
    const live = await getActivePlatformInfo();
    if (!live.ok || (!live.canInsertText && !live.canAttachFiles)) { showToast(live.error || 'No supported destination field detected.', 'error'); return; }
    if (platform?.url && live.url && platform.url !== live.url && !confirm(`Destination changed to ${live.label} (${hostFromUrl(live.url)}). Transfer there?`)) return;
    const preview = buildTransferPreview();
    const hasText = preview.text.trim().length > 0; const hasAttachments = preview.attachments.length > 0;
    if (!hasText && !hasAttachments) { showToast('Nothing to transfer.', 'error'); return; }
    if (transfer.mode === 'replace' && !confirm(`Replace the current content in ${live.label}? This cannot be undone.`)) return;
    transfer.setIsTransferring(true); transfer.setLastResult(null);
    try {
      const res = await transferCollectionToActiveTab({ itemIds: transferIds, mode: transfer.mode, format: transfer.format, formatOptions: transfer.formatOptions, expectedTabId: live.tabId, expectedUrl: live.url });
      const attachmentSuccesses = res.attachments.filter((a) => a.ok).length;
      const partial = !res.ok && (res.textInserted || attachmentSuccesses > 0);
      const msg = res.ok
        ? `Transferred ${hasText ? 'text' : 'attachments'}${res.attachments.length ? ` (${attachmentSuccesses}/${res.attachments.length} attachments inserted; upload unverified)` : ''}. Review before sending.`
        : partial ? `Partially transferred: ${res.textInserted ? 'text inserted' : 'text not inserted'}; ${attachmentSuccesses}/${res.attachments.length} attachments inserted. ${res.error || ''}` : (res.error || 'Transfer failed.');
      transfer.setLastResult(msg);
      if (!res.ok) { showToast(msg, 'error'); if (res.warnings.length) showToast(res.warnings.join(' '), 'warning'); } else showToast('Transfer completed.', 'success');
    } finally { transfer.setIsTransferring(false); void refreshPlatform(); }
  }
  async function handleCopyItem(text: string) { await navigator.clipboard.writeText(text); showToast('Copied.', 'success'); }
  async function handleDeleteItem(id: string) { if (!confirm('Remove this item?')) return; await deleteItem(id); if (selectedCollection) await refreshCollections(selectedCollection.id); showToast('Item deleted.', 'success'); }
  async function handleMove(itemId: string, dir: -1 | 1) { await moveItem(itemId, dir); if (selectedCollection) await refreshItems(selectedCollection.id); }
  async function handleClearAll() { if (!confirm('Clear all ClipRelay local data? This cannot be undone.')) return; await clearAllData(); store.setSelectedCollectionId(null); await refreshCollections(); await refreshStorage(); showToast('All local data cleared.', 'success'); }

  if (privacyConsent === undefined || !hasCurrentPrivacyConsent(privacyConsent)) {
    const declined = privacyConsent?.decision === 'declined';
    return (
      <AppShell>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5">
          <div className="mx-auto max-w-[520px] rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
            <div className="text-[16px] font-semibold text-[var(--color-text)]">Privacy and data use</div>
            <p className="mt-2 text-[12px] leading-5 text-[var(--color-text-secondary)]">
              ClipRelay needs your permission before it can read selected webpage content or clipboard data, take screenshots, handle files and images, inspect writable destination editors, or transfer content to a website you explicitly choose.
            </p>
            <div className="mt-3 space-y-1.5 text-[12px] leading-5 text-[var(--color-text-secondary)]">
              <div>• Content and files are kept in this browser’s local storage unless you transfer them.</div>
              <div>• A destination website may upload or process an attachment after insertion under its own policy.</div>
              <div>• ClipRelay has no account backend, analytics, telemetry, advertising, or data sale.</div>
              <div>• You control each capture and transfer; ClipRelay never submits a prompt automatically.</div>
            </div>
            <button type="button" className="mt-3 text-[12px] font-medium text-[var(--color-accent)] underline" onClick={() => setPrivacySummaryOpen((value) => !value)} aria-expanded={privacySummaryOpen}>
              {privacySummaryOpen ? 'Hide privacy summary' : 'View privacy summary'}
            </button>
            {privacySummaryOpen && <div className="mt-2 rounded-[8px] bg-[var(--color-surface-elevated)] p-3 text-[11px] leading-5 text-[var(--color-text-secondary)]">
              <div>ClipRelay may use broad website access only to perform a capture or destination transfer that you start. It may read clipboard content only when you choose Paste content, capture visible tabs only when you choose Screenshot, and read/import files only when you choose Add files or a capture action. It stores content in IndexedDB and small control records in Chrome local storage. The extension does not monitor clipboard changes or send content to a ClipRelay server.</div>
              <div className="mt-2">Transfers can use a destination’s editor, file input, clipboard, or drop mechanism when supported by Chrome and that site. Sites can immediately upload inserted files. Some browser pages and trusted file pickers cannot be automated.</div>
              <div className="mt-2">Consent version {PRIVACY_CONSENT_VERSION} is stored locally. A future policy change will ask again. Declining or withdrawing consent does not delete your existing collections.</div>
            </div>}
            {declined && <div className="mt-3 rounded-[8px] border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] px-3 py-2 text-[11px] leading-5 text-[var(--color-text-secondary)]">Consent is declined. Existing local collections are preserved; capture and transfer remain paused until you agree.</div>}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => void updatePrivacyConsent('accepted')}>Agree &amp; Continue</Button>
              <Button variant="outline" onClick={() => void updatePrivacyConsent('declined')}>Decline</Button>
            </div>
          </div>
        </main>
      </AppShell>
    );
  }

  const captureActions = {
    onSavePrompt: handleSavePrompt,
    onSaveSelection: handleCaptureSelection,
    onScreenshot: handleScreenshot,
    onAddFiles: handleFiles,
    onPasteContent: handlePasteContent,
    onFileInputClick: () => { if (!selectedCollection) { showToast('Create or select a collection first.', 'error'); return; } fileInputRef.current?.click(); },
    disabled: { savePrompt: platform?.isRestricted || !selectedCollection, saveSelection: platform?.isRestricted || !selectedCollection, screenshot: platform?.isRestricted || !selectedCollection, addFiles: !selectedCollection, pasteContent: !selectedCollection },
    titles: { savePrompt: platform?.isRestricted ? 'Not available on browser pages' : !selectedCollection ? 'Create a collection first' : undefined, saveSelection: platform?.isRestricted ? 'Not available on browser pages' : !selectedCollection ? 'Create a collection first' : undefined },
    capturing,
    fileInputRef,
  };
  const noteEditor = { value: note, onChange: setNote, onSave: handleAddNote, onCancel: () => { setNote(''); setNoteExpanded(false); }, onPaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!selectedCollection) return; const files = Array.from(event.clipboardData.files); const html = event.clipboardData.getData('text/html'); const plain = event.clipboardData.getData('text/plain');
    if (files.length || html) { event.preventDefault(); void (async () => { if (files.length) await handleFiles(files); if (html || plain) await savePastedText(selectedCollection.id, html, plain); await refreshCollections(selectedCollection.id); showToast('Pasted content saved.', 'success'); })().catch((e) => showToast(String(e), 'error')); }
  }, placeholder: 'Add a note or paste content...', disabled: !selectedCollection, expanded: noteExpanded, onToggle: () => setNoteExpanded((v) => !v) };

  const hasCollections = store.collections.length > 0;
  return (
    <AppShell>
      <Header platform={platform} theme={system} onThemeToggle={toggle} onSettingsOpen={() => setSettingsOpen(true)} onRefresh={() => { void refreshPlatform(); void refreshCollections(); void refreshStorage(); }} onReconnect={platform?.tabId ? async () => { try { await browser.runtime.sendMessage({ type: 'ENSURE_CONNECTION', payload: { tabId: platform.tabId } }); void refreshPlatform(); } catch { /* ignore */ } } : undefined} />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-3">
        <div className="space-y-4">
          {store.error && <div className="flex items-start justify-between gap-2 rounded-[10px] border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] px-3 py-2 text-[12px] text-[var(--color-danger)]"><span className="min-w-0 break-words">{store.error}</span><button onClick={() => store.setError(null)} className="shrink-0 rounded p-0.5 hover:bg-black/5" aria-label="Dismiss error"><X size={14} /></button></div>}

          {pendingCapture && (
            <div className="rounded-[10px] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><div className="text-[13px] font-medium text-[var(--color-text)]">Pending capture</div><button onClick={() => setPendingCapture(null)} className="rounded p-1 text-[var(--color-text-secondary)] hover:bg-white/50" aria-label="Dismiss"><X size={14} /></button></div>
              <div className="mb-2 line-clamp-3 break-words text-[12px] text-[var(--color-text-secondary)]">{pendingCapture.content.slice(0, 240) || pendingCapture.type}</div>
              {!!pendingCapture.attachments?.length && <div className="mb-2 space-y-1">{pendingCapture.attachments.map((a, index) => (
                <label key={`${a.filename}-${index}`} className="flex items-start gap-2 text-[11px] text-[var(--color-text-secondary)]"><input type="checkbox" checked={pendingAttachmentSelected[index] !== false && !!a.dataBase64} disabled={!a.dataBase64} onChange={(e) => setPendingAttachmentSelected((prev) => ({ ...prev, [index]: e.target.checked }))} className="mt-0.5" /><span className="min-w-0"><span className="block truncate">{a.filename} · {formatBytes(a.size)}</span><span className={a.dataBase64 ? 'text-[var(--color-success)]' : 'text-[var(--color-warning)]'}>{a.dataBase64 ? 'Original bytes captured' : (a.note || 'Original bytes unavailable; use manual upload.')}</span></span></label>
              ))}</div>}
              <div className="flex items-center gap-2"><Button size="sm" onClick={handleSavePending} disabled={!selectedCollection}>Save to collection</Button>{!selectedCollection && <span className="text-[11px] text-[var(--color-text-secondary)]">Select a collection first.</span>}</div>
            </div>
          )}

          {settingsOpen && <SettingsPanel storage={storage} onClose={() => setSettingsOpen(false)} onClearAll={handleClearAll} onWithdrawConsent={() => { void updatePrivacyConsent('declined'); }} attachmentRetentionEnabled={attachmentRetentionEnabled} onAttachmentRetentionChange={(enabled) => { void handleAttachmentRetentionChange(enabled); }} theme={{ dark, system, setTheme }} />}

          {!hasCollections && !store.loadingCollections ? (
            <div className="rounded-[12px] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-8 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"><FolderPlus size={20} /></div>
              <div className="text-[15px] font-semibold text-[var(--color-text)]">Create your first collection</div>
              <p className="mx-auto mt-1.5 max-w-[260px] text-[12px] leading-5 text-[var(--color-text-secondary)]">Keep your text, images, screenshots, and files organized in one place.</p>
              <Button className="mt-4" onClick={() => setShowCreateDialog(true)}>+ Create collection</Button>
            </div>
          ) : (
            <>
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Collection</div>
                </div>
                <CollectionSelector collections={store.collections} selectedCollectionId={store.selectedCollectionId} onSelect={store.setSelectedCollectionId} onCreate={() => setShowCreateDialog(true)} onRename={handleRenameCollection} onDuplicate={handleDuplicateCollection} onDelete={handleDeleteCollection} loading={store.loadingCollections} />
              </section>

              <section className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Quick capture</div>
                <QuickCapture {...captureActions} />
                {platform?.isRestricted && <div className="text-[11px] leading-5 text-[var(--color-text-secondary)]">Webpage capture and direct transfer are unavailable on this browser page.</div>}
                {!platform?.isRestricted && !platform?.contentScriptConnected && platform?.tabId && <div className="text-[11px] leading-5 text-[var(--color-warning)]">{platform?.error || 'Page access is unavailable. Reload the page or check site access.'}</div>}
                <NoteEditor {...noteEditor} />
              </section>

              <section className={`min-h-0 space-y-2${dropActive ? ' rounded-[12px] ring-2 ring-[var(--color-accent)] ring-offset-2 ring-offset-[var(--color-background)]' : ''}`} onDragEnter={handleDragEnter} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDragEnd={resetDropState} onDrop={(event) => { void handleDrop(event); }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--color-text-secondary)]">Items <span className="ml-1 font-medium normal-case tracking-normal text-[var(--color-text-secondary)]">({store.items.length})</span></div>
                  <ItemToolbar totalItems={store.items.length} selectedCount={transferIds.length} onSelectAll={() => transfer.selectAll(store.items.map((i) => i.id))} onDeselectAll={() => transfer.deselectAll()} onDeleteAll={async () => { if (!selectedCollection) return; const count = store.items.length; if (count === 0) return; if (!confirm(`Delete all ${count} items from "${selectedCollection.name}"? This cannot be undone.`)) return; await deleteAllItemsInCollection(selectedCollection.id); transfer.clearSelection(); await refreshCollections(selectedCollection.id); showToast(`Deleted ${count} item${count === 1 ? '' : 's'}.`, 'success'); }} showActions={store.items.length > 0} />
                </div>
                <ItemList items={store.items.map(item => ({ ...item, attachments: item.attachments || [] }))} selectedIds={new Set(transferIds)} onToggle={(id) => transfer.toggleItem(id)} onCopy={handleCopyItem} onDelete={handleDeleteItem} onMoveUp={(id) => handleMove(id, -1)} onMoveDown={(id) => handleMove(id, 1)} loading={store.loadingItems} emptyMessage={selectedCollection ? 'No items yet' : 'Select a collection'} />
              </section>
            </>
          )}
        </div>
      </main>

      {hasCollections && selectedCollection && <TransferFooter selectedCount={transferIds.length} platformLabel={platform?.label || 'destination'} mode={transfer.mode} onModeChange={transfer.setMode} isTransferring={transfer.isTransferring} canTransfer={!!(platform?.canInsertText || platform?.canAttachFiles)} isRestricted={platform?.isRestricted ?? false} noDestination={!platform?.isRestricted && !platform?.canInsertText && !platform?.canAttachFiles} manualDestMode={manualDestMode} manualDestError={manualDestError} onTransfer={handleTransfer} onCopySelectedText={() => handleCopyItem(buildTransferPreview().text)} onManualDestSelect={startManualDestinationSelection} onCancelManualDest={cancelManualDestinationSelection} transferResult={transfer.lastResult ?? undefined} />}

      <CollectionCreateDialog open={showCreateDialog} onClose={() => setShowCreateDialog(false)} onCreate={handleCreateCollection} />
    </AppShell>
  );
}
