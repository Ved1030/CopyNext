import { browser } from 'wxt/browser';
import type { PlatformId } from '@/types';
import { getAccessibleRoots, resolveFileInputsForComposer } from '@/adapters/capability-engine';

export const ATTACHMENT_RETENTION_KEY = 'cliprelay_attachment_retention_enabled';
export const ATTACHMENT_RETENTION_TTL_MS = 10 * 60 * 1000;
export const RETAINED_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const RETAINED_ATTACHMENT_MAX_TOTAL_BYTES = 50 * 1024 * 1024;
export const RETAINED_ATTACHMENT_MAX_COUNT = 32;

export async function getAttachmentRetentionEnabled(): Promise<boolean> {
  try {
    const values = await browser.storage.local.get(ATTACHMENT_RETENTION_KEY);
    return values[ATTACHMENT_RETENTION_KEY] === true;
  } catch {
    return false;
  }
}

export async function setAttachmentRetentionEnabled(enabled: boolean): Promise<void> {
  await browser.storage.local.set({ [ATTACHMENT_RETENTION_KEY]: enabled });
}

export type ComposerAttachmentRetention = {
  start: () => Promise<void>;
  stop: () => void;
  setEnabled: (enabled: boolean) => void;
  setConsentGranted: (granted: boolean) => void;
  getFiles: (editor: HTMLElement, markers?: string[]) => File[];
  recordCapture: (result: { uniqueVisibleAttachmentCards: number; matchedAttachments: number; recoveredAttachments: number; failures: string[] }) => void;
  getDiagnostics: (editor?: HTMLElement | null) => Record<string, unknown>;
};

type RetentionOptions = {
  doc: Document;
  platform: PlatformId;
  resolveComposer: (target: EventTarget | null) => HTMLElement | null;
  getAttachmentMarkers: (editor: HTMLElement) => string[];
};

type RetainedFile = {
  file: File;
  editor: HTMLElement;
  composerKey: string;
  signature: string;
  markerSignature?: string;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
};

type EvictionReason = 'expired' | 'removed' | 'composer-replaced' | 'submission' | 'navigation' | 'consent-withdrawn' | 'limit' | 'duplicate';

function fileSignature(file: File): string {
  return [file.name, file.size, file.lastModified, file.type].join('\u0001');
}

function descriptorFilename(value: string): string | null {
  const match = value.match(/[A-Za-z0-9][^\n\\/:*?"<>|]{0,180}\.(?:pdf|png|jpe?g|webp|gif|txt|md|csv|docx?|xlsx?|pptx?|zip)(?:\b|$)/i);
  return match?.[0]?.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().toLowerCase() || null;
}

// Card labels often include control text such as “Remove report.pdf”. Match
// against the original name instead of interpreting the entire label as a name.
function identifiesFile(marker: string, file: File): boolean {
  const label = marker.toLowerCase();
  const name = file.name.toLowerCase();
  let index = label.indexOf(name);
  while (index >= 0) {
    const before = index === 0 || /[\s([:"']/.test(label[index - 1]!);
    const after = index + name.length === label.length || /[\s)\]:,"']/.test(label[index + name.length]!);
    if (before && after) return true;
    index = label.indexOf(name, index + 1);
  }
  return false;
}

function editorScope(editor: HTMLElement): HTMLElement {
  return editor.closest('form, [data-testid*="composer" i], [data-testid*="prompt" i], [aria-label*="composer" i], [aria-label*="prompt" i]') as HTMLElement
    || editor.parentElement
    || editor;
}

export function createComposerAttachmentRetention(options: RetentionOptions): ComposerAttachmentRetention {
  const retained = new Map<string, RetainedFile>();
  const trackedEditors = new Set<HTMLElement>();
  const observers = new Map<HTMLElement, MutationObserver>();
  const syncTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const installedRoots = new Set<Document | ShadowRoot>();
  const watchedInputs = new Set<HTMLInputElement>();
  const processedEvents = new WeakSet<Event>();
  const evictionCounts: Record<EvictionReason, number> = {
    expired: 0,
    removed: 0,
    'composer-replaced': 0,
    submission: 0,
    navigation: 0,
    'consent-withdrawn': 0,
    limit: 0,
    duplicate: 0,
  };
  let enabled = false;
  let configurationReady = false;
  let consentGranted = false;
  let started = false;
  let contextId = '';
  let frameScope = 'top';
  let observedFileCount = 0;
  let fileInputEventCount = 0;
  let detachedInputEventCount = 0;
  let associationRejectedCount = 0;
  let pasteEventCount = 0;
  let dropEventCount = 0;
  let originalFileObjectCount = 0;
  let retainedFileObjectCount = 0;
  let currentEditor: HTMLElement | null = null;
  let rootObserver: MutationObserver | null = null;
  let activeUrl = options.doc.URL;
  let lastCapture = { uniqueVisibleAttachmentCards: 0, matchedAttachments: 0, recoveredAttachments: 0, failures: [] as string[] };

  const makeContextId = () => {
    const uuid = globalThis.crypto?.randomUUID?.();
    contextId = uuid || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  const noteEviction = (reason: EvictionReason, count = 1) => {
    evictionCounts[reason] += count;
  };

  const removeEntry = (key: string, reason: EvictionReason) => {
    const entry = retained.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    retained.delete(key);
    noteEviction(reason);
  };

  const clearEditor = (editor: HTMLElement, reason: EvictionReason = 'removed') => {
    const composerKey = composerIdentity(editor);
    for (const [key, entry] of retained) {
      if (entry.editor === editor || entry.composerKey === composerKey) removeEntry(key, reason);
    }
    trackedEditors.delete(editor);
    observers.get(editor)?.disconnect();
    observers.delete(editor);
    const timer = syncTimers.get(editor);
    if (timer) clearTimeout(timer);
    syncTimers.delete(editor);
  };

  const clearAll = () => {
    for (const entry of retained.values()) clearTimeout(entry.timer);
    retained.clear();
    for (const observer of observers.values()) observer.disconnect();
    observers.clear();
    for (const timer of syncTimers.values()) clearTimeout(timer);
    syncTimers.clear();
    trackedEditors.clear();
    currentEditor = null;
  };

  const entryKey = (editor: HTMLElement, file: File) => `${contextId}\u0001${frameScope}\u0001${options.doc.URL}\u0001${options.platform}\u0001${composerIdentity(editor)}\u0001${fileSignature(file)}`;
  const normalizeMarker = (marker: string) => marker.trim().toLowerCase();

  function composerIdentity(editor: HTMLElement): string {
    const scope = editor.closest('form, [data-testid*="composer" i], [data-testid*="prompt" i], [aria-label*="composer" i], [aria-label*="prompt" i]') as HTMLElement | null;
    const root = scope || editor.parentElement || editor;
    const attributes = ['data-testid', 'aria-label', 'role', 'name', 'id']
      .map((name) => `${name}=${root.getAttribute(name) || ''}`)
      .join('|');
    return `${options.doc.URL}\u0001${options.platform}\u0001${attributes}\u0001${root.tagName.toLowerCase()}`;
  }

  const removeExpired = (key: string) => {
    const entry = retained.get(key);
    if (!entry || entry.expiresAt > Date.now()) return;
    removeEntry(key, 'expired');
  };

  const directFiles = (editor: HTMLElement): File[] => resolveFileInputsForComposer(editor, [], options.doc)
    .flatMap((input) => Array.from(input.files || []));

  const syncEditor = (editor: HTMLElement, providedMarkers?: string[], finalCapture = false) => {
    if (options.doc.URL !== activeUrl) {
      noteEviction('navigation', retained.size);
      clearAll();
      activeUrl = options.doc.URL;
    }
    if (!enabled || !consentGranted) {
      clearEditor(editor, 'consent-withdrawn');
      return;
    }
    const composerKey = composerIdentity(editor);
    currentEditor = editor;
    const files = directFiles(editor);
    const markers = providedMarkers ?? options.getAttachmentMarkers(editor);
    for (const [key, entry] of retained) {
      if (entry.composerKey !== composerKey) continue;
      entry.editor = editor;
      const matchingMarkers = markers.filter((marker) => identifiesFile(marker, entry.file));
      const inInput = files.some((file) => fileSignature(file) === entry.signature);
      // A reused input may contain only the most recent selection. Its
      // FileList cannot establish that earlier composer cards were removed.
      if (matchingMarkers.length === 1) {
        entry.markerSignature = normalizeMarker(matchingMarkers[0]!);
      } else if (matchingMarkers.length > 1) {
        if (finalCapture) removeEntry(key, 'composer-replaced');
      } else if (!inInput && finalCapture) {
        removeEntry(key, 'removed');
      } else if (!files.length && !markers.length) {
        // ChatGPT briefly removes all attachment DOM while hydrating the card.
        // Mutation-driven cleanup must not discard the File reference during
        // that gap. A Save prompt call is a final snapshot and passes
        // finalCapture=true, so removed attachments are still excluded then.
        continue;
      }
    }
    if (!files.length && !markers.length && finalCapture) trackedEditors.delete(editor);
  };

  const queueSync = (editor: HTMLElement) => {
    trackedEditors.add(editor);
    if (syncTimers.has(editor)) return;
    syncTimers.set(editor, setTimeout(() => {
      syncTimers.delete(editor);
      syncEditor(editor);
    }, 200));
  };

  const observeEditor = (editor: HTMLElement) => {
    trackedEditors.add(editor);
    if (observers.has(editor) || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => queueSync(editor));
    observer.observe(editorScope(editor), { childList: true, subtree: true, attributes: true, characterData: true });
    observers.set(editor, observer);
  };

  const retainFiles = (editor: HTMLElement, files: File[]) => {
    if (!enabled || !consentGranted || !files.length) return;
    currentEditor = editor;
    observeEditor(editor);
    const composerKey = composerIdentity(editor);
    const existing = [...retained.values()].filter((entry) => entry.composerKey === composerKey);
    let total = existing.reduce((sum, entry) => sum + entry.file.size, 0);
    for (const file of files) {
      if (file.size > RETAINED_ATTACHMENT_MAX_BYTES || total + file.size > RETAINED_ATTACHMENT_MAX_TOTAL_BYTES) {
        noteEviction('limit');
        continue;
      }
      const signature = fileSignature(file);
      const key = entryKey(editor, file);
      if (retained.has(key) || existing.some((entry) => entry.signature === signature)) {
        noteEviction('duplicate');
        continue;
      }
      if (existing.length >= RETAINED_ATTACHMENT_MAX_COUNT) {
        noteEviction('limit');
        break;
      }
      const expiresAt = Date.now() + ATTACHMENT_RETENTION_TTL_MS;
      const timer = setTimeout(() => removeExpired(key), ATTACHMENT_RETENTION_TTL_MS);
      retained.set(key, { file, editor, composerKey, signature, expiresAt, timer });
      existing.push({ file, editor, composerKey, signature, expiresAt, timer });
      retainedFileObjectCount += 1;
      total += file.size;
    }
  };

  const resolveForEvent = (target: EventTarget | null): HTMLElement | null => {
    const editor = options.resolveComposer(target) || currentEditor || options.resolveComposer(null);
    if (editor) {
      currentEditor = editor;
      observeEditor(editor);
    }
    return editor;
  };

  const retainIfEnabled = (editor: HTMLElement, files: File[]) => {
    if (!files.length) return;
    if (enabled) {
      if (consentGranted) retainFiles(editor, files);
      // Consent must already be confirmed by the trusted handshake.
      return;
    }
  };

  const onFileInput = (event: Event) => {
    if (!enabled || !consentGranted) return;
    if (processedEvents.has(event)) return;
    const input = event.composedPath().find((node): node is HTMLInputElement =>
      node instanceof HTMLInputElement && inputTypeIsFile(node)) || null;
    if (!input) return;
    processedEvents.add(event);
    fileInputEventCount += 1;
    if (!input.isConnected) detachedInputEventCount += 1;
    const files = Array.from(input.files || []);
    observedFileCount += files.length;
    originalFileObjectCount += files.length;
    if (!files.length) return;
    const editor = resolveForEvent(input);
    if (!editor) return;
    const associated = resolveFileInputsForComposer(editor, [], options.doc);
    // ChatGPT can detach the input immediately after dispatching `change`.
    // In that case the current DOM snapshot cannot prove association, but the
    // event itself still contains the original File objects. The composer
    // resolver and the active-editor fallback provide the association.
    if (associated.length && !associated.includes(input) && input.isConnected) {
      associationRejectedCount += 1;
      return;
    }
    retainIfEnabled(editor, files);
  };

  const onPaste = (event: Event) => {
    if (!enabled || !consentGranted) return;
    if (processedEvents.has(event)) return;
    const files = Array.from((event as ClipboardEvent).clipboardData?.files || []);
    if (!files.length) return;
    processedEvents.add(event);
    pasteEventCount += 1;
    observedFileCount += files.length;
    originalFileObjectCount += files.length;
    const editor = resolveForEvent(event.target);
    if (editor) retainIfEnabled(editor, files);
  };

  const onDrop = (event: Event) => {
    if (!enabled || !consentGranted) return;
    if (processedEvents.has(event)) return;
    const files = Array.from((event as DragEvent).dataTransfer?.files || []);
    if (!files.length) return;
    processedEvents.add(event);
    dropEventCount += 1;
    observedFileCount += files.length;
    originalFileObjectCount += files.length;
    const editor = resolveForEvent(event.target);
    if (editor) retainIfEnabled(editor, files);
  };

  const onSubmit = (event: Event) => {
    const editor = resolveForEvent(event.target);
    if (editor) clearEditor(editor, 'submission');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const editor = resolveForEvent(event.target);
    if (editor) clearEditor(editor, 'submission');
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const label = target?.closest('label');
    if (label?.control instanceof HTMLInputElement && inputTypeIsFile(label.control)) watchInput(label.control);
    if (target instanceof HTMLInputElement && inputTypeIsFile(target)) watchInput(target);
    const button = target?.closest<HTMLElement>('button, [role="button"]');
    if (!button || !/send|submit|ask|go/i.test(`${button.getAttribute('aria-label') || ''} ${button.getAttribute('title') || ''} ${button.textContent || ''}`)) return;
    const editor = resolveForEvent(button);
    if (editor) clearEditor(editor, 'submission');
  };

  const onFocusIn = (event: Event) => {
    const editor = resolveForEvent(event.target);
    if (editor) currentEditor = editor;
  };

  const onPageHide = () => {
    noteEviction('navigation', retained.size);
    clearAll();
  };
  const onStorageChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'local' || !changes[ATTACHMENT_RETENTION_KEY]) return;
    enabled = changes[ATTACHMENT_RETENTION_KEY].newValue === true;
    if (!enabled) {
      noteEviction('consent-withdrawn', retained.size);
      clearAll();
    }
  };

  const installRoot = (root: Document | ShadowRoot) => {
    if (installedRoots.has(root)) return;
    installedRoots.add(root);
    root.addEventListener('change', onFileInput, true);
    root.addEventListener('input', onFileInput, true);
    root.addEventListener('paste', onPaste, true);
    root.addEventListener('drop', onDrop, true);
    root.addEventListener('focusin', onFocusIn, true);
  };

  // A site may remove an input after opening the native picker. A listener
  // on the input still receives its change event after detachment.
  function watchInput(input: HTMLInputElement) {
    if (watchedInputs.has(input)) return;
    watchedInputs.add(input);
    input.addEventListener('input', onFileInput, true);
    input.addEventListener('change', onFileInput, true);
  }

  const syncListenerRoots = () => {
    const nextRoots = new Set(getAccessibleRoots(options.doc));
    for (const root of installedRoots) {
      if (nextRoots.has(root)) continue;
      root.removeEventListener('change', onFileInput, true);
      root.removeEventListener('input', onFileInput, true);
      root.removeEventListener('paste', onPaste, true);
      root.removeEventListener('drop', onDrop, true);
      root.removeEventListener('focusin', onFocusIn, true);
      installedRoots.delete(root);
    }
    for (const root of nextRoots) {
      installRoot(root);
      for (const input of root.querySelectorAll<HTMLInputElement>('input[type="file"]')) watchInput(input);
    }
  };

  const install = () => {
    if (started) return;
    started = true;
    syncListenerRoots();
    options.doc.addEventListener('submit', onSubmit, true);
    options.doc.addEventListener('keydown', onKeyDown, true);
    options.doc.addEventListener('click', onClick, true);
    options.doc.defaultView?.addEventListener('pagehide', onPageHide, true);
    if (typeof MutationObserver !== 'undefined') {
      rootObserver = new MutationObserver(() => {
        syncListenerRoots();
      });
      rootObserver.observe(options.doc.documentElement || options.doc, { childList: true, subtree: true });
    }
    browser.storage.onChanged.addListener(onStorageChanged);
  };

  const uninstall = () => {
    if (!started) return;
    for (const root of installedRoots) {
      root.removeEventListener('change', onFileInput, true);
      root.removeEventListener('input', onFileInput, true);
      root.removeEventListener('paste', onPaste, true);
      root.removeEventListener('drop', onDrop, true);
      root.removeEventListener('focusin', onFocusIn, true);
    }
    installedRoots.clear();
    for (const input of watchedInputs) {
      input.removeEventListener('input', onFileInput, true);
      input.removeEventListener('change', onFileInput, true);
    }
    watchedInputs.clear();
    options.doc.removeEventListener('submit', onSubmit, true);
    options.doc.removeEventListener('keydown', onKeyDown, true);
    options.doc.removeEventListener('click', onClick, true);
    options.doc.defaultView?.removeEventListener('pagehide', onPageHide, true);
    rootObserver?.disconnect();
    rootObserver = null;
    browser.storage.onChanged.removeListener(onStorageChanged);
    started = false;
  };

  return {
    async start() {
      makeContextId();
      try { frameScope = window.top === window ? 'top' : 'frame'; } catch { frameScope = 'frame'; }
      install();
      // Content scripts run in an untrusted context when local storage is
      // restricted to TRUSTED_CONTEXTS. The extension page supplies the
      // explicit opt-in through setEnabled after this listener is installed.
    },
    stop() {
      uninstall();
      clearAll();
      enabled = false;
      consentGranted = false;
    },
    setEnabled(value) {
      configurationReady = true;
      enabled = value;
      if (!value) {
        noteEviction('consent-withdrawn', retained.size);
        clearAll();
      }
    },
    setConsentGranted(granted) {
      consentGranted = granted;
      if (!granted) clearAll();
    },
    getFiles(editor, markers) {
      if (!enabled || !consentGranted) return [];
      syncEditor(editor, markers, true);
      const composerKey = composerIdentity(editor);
      return [...retained.values()]
        .filter((entry) => entry.composerKey === composerKey && entry.expiresAt > Date.now())
        .map((entry) => entry.file);
    },
    recordCapture(result) {
      lastCapture = { ...result, failures: [...result.failures] };
    },
    getDiagnostics(editor) {
      const markers = editor ? options.getAttachmentMarkers(editor) : [];
      return {
        instanceId: contextId,
        frameScope,
        enabled,
        configurationReady,
        consentGranted,
        listenersInitialized: started,
        fileInputEventCount,
        detachedInputEventCount,
        associationRejectedCount,
        pasteEventCount,
        dropEventCount,
        observedFileCount,
        originalFileObjectCount,
        filesRetained: retainedFileObjectCount,
        cacheCount: editor ? [...retained.values()].filter((entry) => entry.composerKey === composerIdentity(editor)).length : retained.size,
        cacheEvictions: { ...evictionCounts },
        uniqueVisibleAttachmentCards: new Set(markers).size,
        matchedAttachments: lastCapture.matchedAttachments,
        recoveredAttachments: lastCapture.recoveredAttachments,
        recoveryFailureReasons: [...lastCapture.failures],
      };
    },
  };
}

function inputTypeIsFile(input: HTMLInputElement): boolean {
  return input.type.toLowerCase() === 'file';
}
