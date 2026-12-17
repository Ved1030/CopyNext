import { browser } from "wxt/browser";
import { getAdapterForUrl } from "@/adapters";
import {
  inferFilenameFromUrl,
  guessMimeFromName,
} from "@/adapters/conversation-extractor";
import { installFocusTracking, isWritableEditor, rememberFocusedEditor, resolveComposerForPlatform } from "@/adapters/composer-resolver";
import { CONNECTION_PROTOCOL } from "@/services/connection";
import { blobToDataBase64, dataBase64ToBlob } from "@/utils";
import type { CapturePayload } from "@/types";
import { createSelectionConverter } from "@/utils/selection-markdown";
import { detectDestinationCapabilities, getAccessibleRoots, resolveFileInputsForComposer } from "@/adapters/capability-engine";
import { getTransferDiagnostics } from "@/adapters/transfer-diagnostics";
import type { TransferResult } from "@/types";
import { isExtensionSender, validateContentMessage } from "@/services/runtime-validation";
import { readBlobWithinLimit } from "@/utils/limited-response";
import { hasCurrentPrivacyConsent, PRIVACY_CONSENT_REQUIRED_MESSAGE } from "@/services/privacy-consent";
import { createComposerAttachmentRetention, type ComposerAttachmentRetention, RETAINED_ATTACHMENT_MAX_BYTES, RETAINED_ATTACHMENT_MAX_TOTAL_BYTES, RETAINED_ATTACHMENT_MAX_COUNT } from "@/services/composer-attachment-retention";

const turndown = createSelectionConverter();
let activeTransferOperationId: string | null = null;
let lastValidEditor: HTMLElement | null = null;
let activeAttachmentRetention: ComposerAttachmentRetention | null = null;
const transferLedger = new Map<string, Promise<TransferResult>>();
const MAX_TRANSFER_LEDGER_ENTRIES = 64;

function selectionHtmlToMarkdown(
  savedRange?: Range | null,
): { text: string; html: string } | null {
  const sel = window.getSelection();
  const range =
    sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : savedRange;
  if (!range || range.collapsed || !range.commonAncestorContainer.isConnected)
    return null;
  const container = document.createElement("div");
  container.appendChild(range.cloneContents());
  const html = container.innerHTML.trim();
  const markdown =
    html && /<(p|h[1-6]|ul|ol|li|table|a|pre|code|strong|em)\b/i.test(html)
      ? turndown.turndown(html)
      : range.toString();
  return markdown ? { text: markdown, html } : null;
}

function captureSelection(savedRange?: Range | null): CapturePayload | null {
  const result = selectionHtmlToMarkdown(savedRange);
  if (!result) return null;
  return {
    type: "markdown",
    content: result.text,
    sourceUrl: location.href,
    sourceTitle: document.title,
    sourcePlatform: getAdapterForUrl(location.href).id,
  };
}

type UnavailablePromptAttachment = { filename?: string; reason: string };
type PromptAssetCandidate = { url: string; filename?: string; label?: string };
type PromptAttachmentCard = { key: string; descriptor: string; filename?: string };
type PromptAssetDiscovery = { candidates: PromptAssetCandidate[]; cards: PromptAttachmentCard[]; markers: string[] };

const PROMPT_MAX_ATTACHMENT_BYTES = RETAINED_ATTACHMENT_MAX_BYTES;
const PROMPT_MAX_TOTAL_BYTES = RETAINED_ATTACHMENT_MAX_TOTAL_BYTES;
const PROMPT_MAX_ATTACHMENTS = RETAINED_ATTACHMENT_MAX_COUNT;

function readComposerText(editor: HTMLElement): string {
  const tag = editor.tagName.toLowerCase();
  if (tag === "textarea" || tag === "input") return (editor as HTMLInputElement | HTMLTextAreaElement).value || "";
  const clone = editor.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("button, [role=button], input[type=file], [contenteditable='false'], [data-testid*='attachment' i], [data-testid*='file' i]").forEach((element) => element.remove());
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { parts.push(node.textContent || ""); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    if (element.tagName.toLowerCase() === "br") { parts.push("\n"); return; }
    const before = parts.length;
    Array.from(element.childNodes).forEach(walk);
    if (/^(div|p|li|blockquote|pre|h[1-6])$/i.test(element.tagName) && parts.length > before && !parts[parts.length - 1]?.endsWith("\n")) parts.push("\n");
  };
  walk(clone);
  return parts.join("").replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function isSafePromptAssetUrl(value: string): boolean {
  return /^(?:https?|blob|data):/i.test(value.trim());
}

function isComposerAssociated(editor: HTMLElement, element: Element): boolean {
  if (editor === element || editor.contains(element) || element.contains(editor)) return true;
  const editorForm = editor.closest("form");
  if (editorForm && element.closest("form") === editorForm) return true;
  const scope = editor.closest('[data-testid*="composer" i], [data-testid*="prompt" i], [aria-label*="composer" i], [aria-label*="prompt" i]');
  if (scope && scope.contains(element)) return true;
  const parent = editor.parentElement;
  return !!parent && parent !== editor.ownerDocument.body && parent.contains(element);
}

function attachmentDescriptor(element: Element): string {
  return [
    element.getAttribute("aria-label"),
    element.getAttribute("title"),
    element.getAttribute("data-testid"),
    element.getAttribute("data-attachment-id"),
    element.getAttribute("data-file-id"),
    element.textContent,
  ].filter(Boolean).join(" ").trim();
}

function filenameFromDescriptor(descriptor: string, fallback: string): string {
  const match = descriptor.match(/[A-Za-z0-9][^\n\\/:*?"<>|]{0,180}\.(?:pdf|png|jpe?g|webp|gif|txt|md|csv|docx?|xlsx?|pptx?|zip)(?:\b|$)/i);
  return (match?.[0] || fallback).replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || fallback;
}

function attachmentCardRoot(element: HTMLElement): HTMLElement {
  return element.closest<HTMLElement>('[data-attachment-id], [data-file-id], [data-testid*="attachment" i], [data-testid*="file" i], [data-testid*="upload" i], figure, [role="listitem"], li') || element;
}

function isAttachmentCard(element: HTMLElement, descriptor: string): boolean {
  if (element.tagName.toLowerCase() === "input" && (element as HTMLInputElement).type === "file") return false;
  const filename = filenameFromDescriptor(descriptor, "");
  const explicitIdentity = element.hasAttribute("data-attachment-id") || element.hasAttribute("data-file-id");
  if (filename || explicitIdentity) return true;
  if (/add file|attach|upload|remove|delete|download|send|submit/i.test(descriptor)) return false;
  return /attachment|file|document|image|pdf/i.test(descriptor) && !!element.closest('figure, [role="listitem"], li, [data-testid*="attachment" i], [data-testid*="file" i]');
}

function collectPromptAssetCandidates(editor: HTMLElement): PromptAssetDiscovery {
  const candidates: PromptAssetCandidate[] = [];
  const cards: PromptAttachmentCard[] = [];
  const cardRoots = new Map<HTMLElement, PromptAttachmentCard>();
  const seen = new Set<string>();
  const roots = getAccessibleRoots(document);
  const selector = 'a[href], img[data-original-url], img[data-download-url], [data-original-url], [data-download-url], [data-attachment-id], [data-file-id], [data-testid*="attachment" i], [data-testid*="upload" i], [aria-label*="attachment" i], [aria-label*="file" i], [aria-label*="document" i], [aria-label*="image" i], button[aria-label], [role="button"][aria-label]';
  for (const root of roots) {
    for (const element of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
      if (!isComposerAssociated(editor, element)) continue;
      const card = attachmentCardRoot(element);
      const descriptor = attachmentDescriptor(card);
      const controlOnly = card === element && element.matches('button, [role="button"], input') && /remove|delete|download|add file|attach|upload/i.test(descriptor);
      if (controlOnly) continue;
      if (!isAttachmentCard(card, descriptor)) continue;
      if (!cardRoots.has(card)) {
        const filename = filenameFromDescriptor(descriptor, "");
        const key = card.getAttribute("data-attachment-id") || card.getAttribute("data-file-id") || filename || `card-${cards.length}`;
        const record = { key, descriptor, filename: filename || undefined };
        cardRoots.set(card, record);
        cards.push(record);
      }
      const anchor = element.matches("a[href]") ? element as HTMLAnchorElement : element.querySelector<HTMLAnchorElement>("a[href]");
      const image = element.matches("img") ? element as HTMLImageElement : element.querySelector<HTMLImageElement>("img");
      const rawUrl = element.getAttribute("data-original-url") || element.getAttribute("data-download-url") || anchor?.href || "";
      const url = rawUrl.trim();
      if (!url || !isSafePromptAssetUrl(url)) continue;
      const download = anchor?.download || element.getAttribute("download") || "";
      const looksLikeFile = !!download || /(?:download|attachment|file|pdf|docx?|xlsx?|pptx?|zip)(?:[/?#]|$)/i.test(`${url} ${descriptor}`);
      if (!looksLikeFile && !image) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      const fallback = inferFilenameFromUrl(url, image ? "image" : "attachment");
      candidates.push({ url, filename: download || filenameFromDescriptor(descriptor, fallback), label: descriptor || undefined });
    }
  }
  return { candidates, cards, markers: cards.map((card) => card.descriptor) };
}

async function captureComposerPrompt(adapterId: ReturnType<typeof getAdapterForUrl>["id"]): Promise<{ capture?: CapturePayload; unavailable: UnavailablePromptAttachment[]; error?: string }> {
  const editor = resolveComposerForPlatform(adapterId, document, lastValidEditor);
  if (!editor) return { unavailable: [], error: "No active writable composer was found on this page." };
  lastValidEditor = editor;
  const content = readComposerText(editor);
  const unavailable: UnavailablePromptAttachment[] = [];
  const attachments: CapturePayload["attachments"] = [];
  const seen = new Set<string>();
  let totalBytes = 0;

  const discovered = collectPromptAssetCandidates(editor);

  const addFile = async (file: File, originalUrl?: string) => {
    const filename = file.name || "attachment";
    if (file.size > PROMPT_MAX_ATTACHMENT_BYTES) {
      unavailable.push({ filename, reason: "Attachment exceeds the 25 MB limit." });
      return;
    }
    if (totalBytes + file.size > PROMPT_MAX_TOTAL_BYTES) {
      unavailable.push({ filename, reason: "The prompt attachments exceed the 50 MB aggregate limit." });
      return;
    }
    const dataBase64 = await blobToDataBase64(file);
    const key = `${file.size}:${dataBase64}`;
    if (seen.has(key)) return;
    if (attachments.length >= PROMPT_MAX_ATTACHMENTS) {
      unavailable.push({ filename, reason: "The prompt contains more than 32 attachments." });
      return;
    }
    seen.add(key);
    attachments.push({ filename, mimeType: file.type || "application/octet-stream", dataBase64, size: file.size, originalUrl, sourceUrl: location.href, status: "captured" });
    totalBytes += file.size;
  };

  const inputs = resolveFileInputsForComposer(editor, [], document);
  const directFiles = inputs.flatMap((input) => Array.from(input.files || []));
  const retainedFiles = activeAttachmentRetention?.getFiles(editor, discovered.markers) || [];
  for (const file of directFiles) {
      try { await addFile(file); } catch (error) { unavailable.push({ filename: file.name, reason: error instanceof Error ? error.message : "The composer file could not be read." }); }
  }

  for (const file of retainedFiles) {
    try { await addFile(file); } catch (error) { unavailable.push({ filename: file.name, reason: error instanceof Error ? error.message : "The retained composer file could not be read." }); }
  }

  for (const candidate of discovered.candidates) {
    if (seen.size >= PROMPT_MAX_ATTACHMENTS) break;
    try {
      const fetched = await fetchAssetBytes(candidate.url);
      if (!fetched.ok || !fetched.dataBase64) throw new Error(fetched.error || "Original bytes were unavailable.");
      const mimeType = fetched.mimeType || guessMimeFromName(candidate.filename || "attachment");
      if (mimeType.toLowerCase().includes("text/html")) throw new Error("The attachment URL returned a webpage, not file bytes.");
      const blob = dataBase64ToBlob(fetched.dataBase64, mimeType);
      await addFile(new File([blob], candidate.filename || fetched.filename || "attachment", { type: mimeType }), candidate.url);
    } catch (error) {
      unavailable.push({ filename: candidate.filename, reason: error instanceof Error ? error.message : "Original attachment bytes were unavailable." });
    }
  }
  for (const card of discovered.cards) {
    if (attachments.some((attachment) => card.descriptor.toLowerCase().includes(attachment.filename.toLowerCase()))) continue;
    unavailable.push({ filename: card.filename || "attachment", reason: "The composer exposes an attachment card but not its original file bytes." });
  }
  activeAttachmentRetention?.recordCapture({
    uniqueVisibleAttachmentCards: discovered.cards.length,
    matchedAttachments: discovered.cards.length ? Math.min(discovered.cards.length, attachments.length) : attachments.length,
    recoveredAttachments: attachments.length,
    // Diagnostics deliberately keep only failure reasons. Filenames and
    // prompt text must never be emitted through the development endpoint.
    failures: unavailable.map((item) => item.reason.includes('limit') ? 'size-or-count-limit' : 'original-bytes-unavailable'),
  });
  if (!content.trim() && !attachments.length) {
    return { unavailable, error: unavailable.length ? "The composer text is empty and attached file bytes were unavailable." : "The composer is empty." };
  }
  return {
    unavailable,
    capture: {
      type: "prompt",
      content,
      sourcePlatform: adapterId,
      sourceUrl: location.href,
      sourceTitle: document.title,
      attachments: attachments.length ? attachments : undefined,
    },
  };
}

async function fetchAssetBytes(url: string) {
  if (!url) return { ok: false, error: "Missing URL." };
  const allowed = /^(https?:|data:|blob:)/i.test(url);
  if (!allowed) return { ok: false, error: "Unsupported URL scheme." };
  if (url.startsWith("data:")) {
    const m = url.match(/^data:([^;,]+)?(;base64)?,(.*)$/i);
    if (!m) return { ok: false, error: "Invalid data URL." };
    const mimeType = m[1] || "application/octet-stream";
    const isBase64 = !!m[2];
    const data = m[3] || "";
    const dataBase64 = isBase64
      ? data
      : btoa(unescape(encodeURIComponent(decodeURIComponent(data))));
    const bin = atob(dataBase64);
    if (bin.length > 20 * 1024 * 1024)
      return { ok: false, error: "Asset too large (20MB limit)." };
    return {
      ok: true,
      dataBase64,
      mimeType,
      size: bin.length,
      filename: `data-asset`,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      // Preserve cookies for same-origin authenticated assets, but never send
      // the source page's credentials to a cross-origin resource automatically.
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok)
      return { ok: false, error: `Failed to fetch asset (${res.status}).` };
    if (Number(res.headers.get("content-length")) > 20 * 1024 * 1024)
      return {
        ok: false,
        error: "Asset too large (20MB limit). Use Add files.",
      };
    const blob = await readBlobWithinLimit(res, 20 * 1024 * 1024);
    if (!blob)
      return { ok: false, error: "Asset too large (20MB limit)." };
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk)
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    const name = (() => {
      try {
        const n = decodeURIComponent(
          new URL(url, location.href).pathname.split("/").pop() || "asset",
        );
        return n.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_");
      } catch {
        return "asset";
      }
    })();
    const disposition = res.headers.get("content-disposition") || "";
    const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    const headerName = encodedName
      ? decodeURIComponent(encodedName)
      : disposition.match(/filename="([^"]+)"/i)?.[1];
    return {
      ok: true,
      dataBase64: btoa(binary),
      mimeType: blob.type || guessMimeFromName(name),
      size: blob.size,
      filename: (headerName || name).replace(/[\\/:*?"<>|\x00-\x1f]/g, "_"),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function captureOriginalAsset(
  url: string,
  type: "image" | "file",
  filename?: string,
): Promise<CapturePayload> {
  const fetched = await fetchAssetBytes(url);
  if (!fetched.ok || !fetched.dataBase64)
    throw new Error(
      fetched.error ||
        "Original bytes were not accessible. Use manual upload or download-and-add.",
    );
  if (type === "image" && !fetched.mimeType?.startsWith("image/"))
    throw new Error(
      "The page did not return original image bytes. Download the image and use Add files.",
    );
  if (fetched.mimeType?.includes("text/html"))
    throw new Error(
      "The link returned a webpage, not a file. Download the original file and use Add files.",
    );
  const name =
    fetched.filename ||
    filename ||
    inferFilenameFromUrl(url, type === "image" ? "image" : "file");
  return {
    type,
    content: "",
    sourceUrl: location.href,
    sourceTitle: document.title,
    sourcePlatform: getAdapterForUrl(location.href).id,
    attachments: [
      {
        filename: name,
        mimeType: fetched.mimeType || guessMimeFromName(name),
        dataBase64: fetched.dataBase64,
        size: fetched.size || 0,
        originalUrl: url,
        sourceUrl: location.href,
        status: "captured",
      },
    ],
  };
}

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_start",
  main(ctx) {
    const page = window as typeof window & { __copynextCleanup?: () => void };
    page.__copynextCleanup?.();
    let privacyConsentGranted = false;
    let featureCleanup: (() => void) | null = null;
    let attachmentRetention: ComposerAttachmentRetention | null = null;
    let savedSelection: Range | null = null;
    let savedField: {
      element: HTMLInputElement | HTMLTextAreaElement;
      start: number;
      end: number;
    } | null = null;
    let selectionUrl = location.href;

    function ensureAttachmentRetention() {
      if (attachmentRetention) return attachmentRetention;
      const adapter = getAdapterForUrl(location.href);
      attachmentRetention = createComposerAttachmentRetention({
        doc: document,
        platform: adapter.id,
        resolveComposer: (target) => resolveComposerForPlatform(adapter.id, document, target instanceof HTMLElement ? target : lastValidEditor),
        getAttachmentMarkers: (editor) => collectPromptAssetCandidates(editor).markers,
      });
      activeAttachmentRetention = attachmentRetention;
      void attachmentRetention.start();
      return attachmentRetention;
    }

    // Register capture listeners before the asynchronous privacy handshake.
    // The retention service still refuses to store files until both privacy
    // consent and the explicit retention preference are confirmed.
    ensureAttachmentRetention();

    const rememberSelection = () => {
      if (!document.hasFocus()) return;
      const selection = window.getSelection();
      savedSelection =
        selection && selection.rangeCount && !selection.isCollapsed
          ? selection.getRangeAt(0).cloneRange()
          : null;
      const active = document.activeElement;
      savedField =
        (active instanceof HTMLTextAreaElement ||
          (active instanceof HTMLInputElement &&
            ["text", "search", "url"].includes(active.type))) &&
        active.selectionStart !== null &&
        active.selectionEnd !== null &&
        active.selectionStart !== active.selectionEnd
          ? {
              element: active,
              start: active.selectionStart,
              end: active.selectionEnd,
            }
          : null;
      selectionUrl = location.href;
    };
    function activatePageFeatures() {
      if (featureCleanup) return;
      privacyConsentGranted = true;
      // Retire the previous release's optional message-button observer only
      // after consent allows webpage inspection.
      const legacy = (window as any).__copynextMessageActionState;
      legacy?.observer?.disconnect();
      if (legacy?.timer !== undefined) clearTimeout(legacy.timer);
      delete (window as any).__copynextMessageActionState;
      document.querySelectorAll("[data-copynext-message-action]").forEach((button) => button.remove());
      const focusCleanup = installFocusTracking(document);
      document.addEventListener("selectionchange", rememberSelection);
      ensureAttachmentRetention().setConsentGranted(true);
      featureCleanup = () => {
        document.removeEventListener("selectionchange", rememberSelection);
        focusCleanup();
        savedSelection = null;
        savedField = null;
        lastValidEditor = null;
        privacyConsentGranted = false;
      };
    }

    function deactivatePageFeatures() {
      cancelManualDestinationSelection();
      featureCleanup?.();
      featureCleanup = null;
      attachmentRetention?.stop();
      attachmentRetention = null;
      activeAttachmentRetention = null;
      privacyConsentGranted = false;
    }

    let manualDestCleanup: (() => void) | null = null;
    let manualDestResolve:
      ((value: { ok: boolean; error?: string }) => void) | null = null;

    function isValidManualTarget(element: Element): element is HTMLElement {
      if (!element || element.nodeType !== 1) return false;
      if (!element.isConnected) return false;
      const tag = element.tagName.toLowerCase();
      if (tag === "input") {
        const input = element as HTMLInputElement;
        if (
          input.disabled ||
          input.readOnly ||
          input.hasAttribute("disabled") ||
          input.hasAttribute("readonly")
        )
          return false;
        if (!["text", "search", "url", ""].includes(input.type)) return false;
        return true;
      }
      if (tag === "textarea") {
        const textarea = element as HTMLTextAreaElement;
        if (
          textarea.disabled ||
          textarea.readOnly ||
          textarea.hasAttribute("disabled") ||
          textarea.hasAttribute("readonly")
        )
          return false;
        return true;
      }
      const htmlElement = element as HTMLElement;
      if (
        htmlElement.isContentEditable ||
        element.getAttribute("contenteditable") === "true"
      ) {
        if (
          element.getAttribute("contenteditable") === "false" ||
          element.getAttribute("aria-readonly") === "true"
        )
          return false;
        return true;
      }
      if (element.getAttribute("role") === "textbox") return true;
      return false;
    }

    function highlightElement(element: HTMLElement, highlight: boolean) {
      if (highlight) {
        element.style.outline = "2px solid #059669";
        element.style.outlineOffset = "2px";
        element.style.boxShadow = "0 0 0 4px rgba(5, 150, 105, 0.2)";
      } else {
        element.style.outline = "";
        element.style.outlineOffset = "";
        element.style.boxShadow = "";
      }
    }

    async function startManualDestinationSelection(): Promise<{
      ok: boolean;
      error?: string;
    }> {
      return new Promise((resolve) => {
        if (manualDestCleanup) {
          manualDestCleanup();
        }
        manualDestResolve = resolve;

        const handleClick = (event: MouseEvent) => {
          const target = event.target as HTMLElement;
          if (!target) return;

          // Find the nearest valid writable element
          let current: Element | null = target;
          let validTarget: HTMLElement | null = null;
          while (current && current !== document.body) {
            if (isValidManualTarget(current)) {
              validTarget = current;
              break;
            }
            current = current.parentElement;
          }

          if (!validTarget) {
            // No valid target found, continue listening
            return;
          }

          event.preventDefault();
          event.stopPropagation();

          // Validate the target is visible and writable
          const rect = validTarget.getBoundingClientRect();
          const style = window.getComputedStyle(validTarget);
          if (
            rect.width === 0 ||
            rect.height === 0 ||
            style.display === "none" ||
            style.visibility === "hidden"
          ) {
            return;
          }

          // Highlight the selected element
          highlightElement(validTarget, true);

          // Store the target for transfer
          (window as any).__cliprelayManualDest = validTarget;

          // Clean up
          manualDestCleanup?.();
          manualDestCleanup = null;

          if (manualDestResolve) {
            manualDestResolve({ ok: true });
            manualDestResolve = null;
          }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancelManualDestinationSelection();
            if (manualDestResolve) {
              manualDestResolve({
                ok: false,
                error: "Destination selection cancelled.",
              });
              manualDestResolve = null;
            }
          }
        };

        document.addEventListener("click", handleClick, true);
        document.addEventListener("keydown", handleKeyDown, true);

        // Visual indicator that selection mode is active
        document.body.style.cursor = "crosshair";

        manualDestCleanup = () => {
          document.removeEventListener("click", handleClick, true);
          document.removeEventListener("keydown", handleKeyDown, true);
          document.body.style.cursor = "";
          const prevTarget = (window as any).__cliprelayManualDest;
          if (prevTarget) highlightElement(prevTarget, false);
          delete (window as any).__cliprelayManualDest;
        };
      });
    }

    function cancelManualDestinationSelection() {
      if (manualDestCleanup) {
        manualDestCleanup();
        manualDestCleanup = null;
      }
      if (manualDestResolve) {
        manualDestResolve({
          ok: false,
          error: "Destination selection cancelled.",
        });
        manualDestResolve = null;
      }
    }

    const listener: Parameters<
      typeof browser.runtime.onMessage.addListener
    >[0] = (message: any, _sender, sendResponse) => {
      if (!isExtensionSender(_sender, browser.runtime.id)) return;
      if (message?.type === "PRIVACY_CONSENT_UPDATED") {
        if (!message.accepted) {
          deactivatePageFeatures();
          sendResponse({ ok: true });
          return true;
        }
        void browser.runtime.sendMessage({ type: "GET_PRIVACY_CONSENT" }).then((state: any) => {
          if (hasCurrentPrivacyConsent(state?.state ?? null)) {
            ensureAttachmentRetention().setEnabled(state?.attachmentRetentionEnabled === true);
            activatePageFeatures();
          }
          sendResponse({ ok: true });
        }).catch(() => sendResponse({ ok: false }));
        return true;
      }
      if (message?.type === "ATTACHMENT_RETENTION_UPDATED") {
        if (typeof message.enabled !== "boolean") {
          sendResponse({ ok: false, error: "Invalid attachment retention setting." });
          return true;
        }
        ensureAttachmentRetention().setEnabled(message.enabled);
        sendResponse({ ok: true });
        return true;
      }
      // PING is a non-data readiness handshake. The background has already
      // enforced privacy consent before requesting a connection, while a
      // freshly reinjected content script may still be awaiting its async
      // consent-state read. Do not turn that harmless startup race into a
      // connection failure; every data-bearing message remains gated below.
      if (message?.type === "PING") {
        sendResponse({ ok: true, protocol: CONNECTION_PROTOCOL });
        return true;
      }
      if (!privacyConsentGranted) {
        sendResponse({ ok: false, error: PRIVACY_CONSENT_REQUIRED_MESSAGE });
        return true;
      }
      const validation = validateContentMessage(message);
      if (!validation.ok) { sendResponse({ ok: false, error: validation.error }); return true; }
      const adapter = getAdapterForUrl(location.href);

      if (message.type === "GET_PLATFORM_INFO") {
        const caps = adapter.getCapabilities();
        const destination = detectDestinationCapabilities(adapter.id);
        const info = {
          ok: true,
          platform: adapter.id,
          label: adapter.label,
          canInsertText: caps.canInsertText && destination.writableText,
          canAttachFiles: caps.canAttachFiles && destination.mechanisms.length > 0,
          capabilities: {
            richText: destination.richText,
            fileInputs: destination.fileInputs.length,
            attachmentControls: destination.attachmentControls.length,
            dropZones: destination.dropZones.length,
            acceptsImages: destination.acceptsImages,
            acceptsDocuments: destination.acceptsDocuments,
            acceptsMultiple: destination.acceptsMultiple,
          },
          canCaptureConversation: caps.canCaptureConversation,
          url: location.href,
          title: document.title,
        };
        if (import.meta.env.DEV)
          console.debug("[CopyNext] GET_PLATFORM_INFO", {
            url: info.url,
            platform: info.platform,
            label: info.label,
            canCaptureConversation: info.canCaptureConversation,
          });
        sendResponse(info);
        return true;
      }

      if (message.type === "GET_TRANSFER_DIAGNOSTICS") {
        if (!import.meta.env.DEV && import.meta.env.MODE !== 'diagnostic') { sendResponse({ ok: false, error: "Diagnostics are disabled in production builds." }); return true; }
        const editor = resolveComposerForPlatform(adapter.id, document, lastValidEditor);
        sendResponse({ ok: true, diagnostics: { buildMode: import.meta.env.MODE, extensionId: browser.runtime.id, receiverReady: true, ...getTransferDiagnostics(adapter.id), attachmentRetention: activeAttachmentRetention?.getDiagnostics(editor) || { enabled: false, listenersInitialized: false } } });
        return true;
      }

      if (message.type === "CAPTURE_PROMPT") {
        captureComposerPrompt(adapter.id)
          .then((result) => result.capture
            ? sendResponse({ ok: true, capture: result.capture, unavailable: result.unavailable })
            : sendResponse({ ok: false, error: result.error || "The current composer could not be captured.", unavailable: result.unavailable }))
          .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Prompt capture failed." }));
        return true;
      }

      if (message.type === "CAPTURE_SELECTION") {
        const field =
          selectionUrl === location.href && savedField?.element.isConnected
            ? savedField
            : null;
        const capture = field
          ? {
              type: "text",
              content: field.element.value.slice(field.start, field.end),
              sourceUrl: location.href,
              sourceTitle: document.title,
            }
          : captureSelection(
              selectionUrl === location.href ? savedSelection : null,
            );
        sendResponse(
          capture
            ? { ok: true, capture }
            : {
                ok: false,
                error:
                  "No selected text detected. Select text on the page first.",
              },
        );
        return true;
      }

      if (message.type === "CAPTURE_IMAGE" || message.type === "CAPTURE_FILE") {
        captureOriginalAsset(
          String(message.payload?.url || ""),
          message.type === "CAPTURE_IMAGE" ? "image" : "file",
          message.payload?.filename,
        )
          .then((capture) => sendResponse({ ok: true, capture }))
          .catch((e) =>
            sendResponse({
              ok: false,
              error:
                e instanceof Error
                  ? e.message
                  : "Original bytes were not accessible. Use manual upload.",
            }),
          );
        return true;
      }

      if (message.type === "FETCH_ASSET_BYTES") {
        fetchAssetBytes(String(message.payload?.url || ""))
          .then((res) => sendResponse(res))
          .catch((e) =>
            sendResponse({
              ok: false,
              error: e instanceof Error ? e.message : "Asset fetch failed.",
            }),
          );
        return true;
      }

      if (message.type === "START_MANUAL_DESTINATION_SELECTION") {
        (async () => {
          try {
            const result = await startManualDestinationSelection();
            sendResponse(result);
          } catch (e) {
            sendResponse({
              ok: false,
              error:
                e instanceof Error
                  ? e.message
                  : "Failed to start destination selection.",
            });
          }
        })();
        return true;
      }

      if (message.type === "CANCEL_MANUAL_DESTINATION_SELECTION") {
        cancelManualDestinationSelection();
        sendResponse({ ok: true });
        return true;
      }

      if (message.type === "TRANSFER_TO_PAGE") {
        const payload = message.payload as {
          operationId: string;
          expectedUrl?: string;
          expiresAt?: number;
          text: string;
          attachments: Array<{
            attachmentId: string;
            filename: string;
            mimeType: string;
            dataBase64: string;
          }>;
          mode: "append" | "replace";
        };
        if (payload.expiresAt && Date.now() > payload.expiresAt) {
          sendResponse({
            ok: false,
            operationId: payload.operationId,
            platform: adapter.id,
            textInserted: false,
            attachments: [],
            warnings: [],
            error: "Transfer expired before insertion. Nothing was inserted.",
          });
          return true;
        }
        if (payload.expectedUrl) {
          try {
            const expected = new URL(payload.expectedUrl);
            const actual = new URL(location.href);
            if (expected.origin !== actual.origin) {
              sendResponse({
                ok: false,
                operationId: payload.operationId,
                platform: adapter.id,
                textInserted: false,
                attachments: [],
                warnings: [],
                error: "Destination site changed before transfer. Nothing was inserted.",
              });
              return true;
            }
          } catch { /* ignore */ }
        }
        const existingOperation = transferLedger.get(payload.operationId);
        if (existingOperation) {
          existingOperation.then(sendResponse).catch((error) => sendResponse({ ok: false, operationId: payload.operationId, platform: adapter.id, textInserted: false, attachments: [], warnings: [], error: error instanceof Error ? error.message : 'Transfer failed.' }));
          return true;
        }
        if (activeTransferOperationId) {
          sendResponse({
            ok: false,
            operationId: payload.operationId,
            platform: adapter.id,
            textInserted: false,
            attachments: [],
            warnings: [],
            error: "Another transfer is already running on this page.",
          });
          return true;
        }

        // Resolve destination with priority: manual selection > last valid focused editor > adapter/platform resolver.
        const manualDest = (window as any).__cliprelayManualDest;
        let originalDetectEditor: (() => HTMLElement | null) | null = null;
        const allowSearchFields = adapter.id === 'generic' || adapter.id === 'google';
        const remembered = (lastValidEditor && lastValidEditor.isConnected && isWritableEditor(lastValidEditor, { allowSearchFields })) ? lastValidEditor : null;
        if (manualDest && manualDest.isConnected && isValidManualTarget(manualDest)) {
          originalDetectEditor = adapter.detectEditor;
          adapter.detectEditor = () => manualDest;
          lastValidEditor = manualDest;
        } else if (remembered) {
          // Keep adapter detection first for platform-specific pages; fall back to remembered generic editor.
          originalDetectEditor = adapter.detectEditor;
          adapter.detectEditor = () => resolveComposerForPlatform(adapter.id as any, document, remembered) || remembered;
        } else {
          // Ensure generic pages can use focus-tracked resolver.
          originalDetectEditor = adapter.detectEditor;
          adapter.detectEditor = () => resolveComposerForPlatform(adapter.id as any, document, null);
        }

        activeTransferOperationId = payload.operationId;
        let resolveTransfer!: (result: TransferResult) => void;
        const operationPromise = new Promise<TransferResult>((resolve) => { resolveTransfer = resolve; });
        transferLedger.set(payload.operationId, operationPromise);
        while (transferLedger.size > MAX_TRANSFER_LEDGER_ENTRIES) transferLedger.delete(transferLedger.keys().next().value as string);
        const finishResponse = (result: TransferResult) => { resolveTransfer(result); sendResponse(result); };
        (async () => {
          try {
            let insert: { ok: boolean; verified?: boolean; textPresent?: boolean; error?: string; warning?: string } = { ok: true, verified: true, textPresent: false };
            const requestedText = (payload.text || "").trim().length > 0;
            if (requestedText)
              insert = await adapter.insertText(payload.text, payload.mode);
            const warnings: string[] = [];
            if (insert.warning) warnings.push(insert.warning);
            const attachmentResults: Array<{
              itemId: string;
              ok: boolean;
              message: string;
              status?: "failed" | "attempted" | "pending" | "verified";
            }> = [];
            if (payload.expectedUrl && payload.expectedUrl !== location.href) {
                finishResponse({
                operationId: payload.operationId,
                ok: false,
                platform: adapter.id,
                textInserted: !!requestedText && (insert.ok || !!insert.textPresent),
                attachments: [],
                warnings,
                error:
                  "Destination changed during insertion. Review the page before retrying.",
              });
              return;
            }
            // Text and attachments are independent. A verified destination remains
            // safe for the second component even when the text framework rejects the first.
            const canAttemptAttachments = payload.attachments.length > 0;
            if (canAttemptAttachments) {
              const files = payload.attachments.map(
                (a) =>
                  new File(
                    [dataBase64ToBlob(a.dataBase64, a.mimeType)],
                    a.filename,
                    { type: a.mimeType },
                  ),
              );
              try {
                const attRes = await adapter.attachFiles(files, { operationId: payload.operationId, attachmentIds: payload.attachments.map((attachment, index) => attachment.attachmentId || String(index)) });
                for (const [index, a] of payload.attachments.entries()) {
                  const attachmentId = `${payload.operationId}:${a.attachmentId || index}`;
                  const failed = attRes.failed.find((f) => f.attachmentId === attachmentId) || attRes.failed.find((f) => f.name === a.filename);
                  const attempt = attRes.attempts?.find((entry) => entry.attachmentId === attachmentId) || attRes.attempts?.find((entry) => entry.name === a.filename);
                  const status = attempt?.status ?? (failed ? "failed" : "attempted");
                  attachmentResults.push({
                    itemId: attachmentId,
                    ok: !failed && (attRes.attachedIds?.includes(attachmentId) ?? attRes.attached.includes(a.filename)) && status === "verified",
                    status,
                    message:
                      failed?.error ??
                      (status === "verified" ? "Attachment acknowledged by the destination." : status === "pending" ? "Attachment accepted by the input; destination acknowledgement is pending." : "Insertion attempted; destination acknowledgement is unavailable."),
                  });
                }
                if (!attRes.ok && attRes.error) warnings.push(attRes.error);
                if (attRes.duplicateCount) warnings.push(`The destination reported ${attRes.duplicateCount} unexpected duplicate attachment acknowledgement(s).`);
                if (attRes.preserved)
                  warnings.push(
                    `Preserved ${attRes.preserved} attachment(s) already present in the destination composer.`,
                  );
                if (attachmentResults.some((result) => result.status === "attempted" || result.status === "verified")) {
                  warnings.push(
                    "Destination sites may upload files immediately after insertion.",
                  );
                }
              } catch (e) {
                const msg =
                  e instanceof Error ? e.message : "Attachment failed.";
                warnings.push(msg);
                for (const a of payload.attachments)
                  attachmentResults.push({
                    itemId: a.filename,
                    ok: false,
                    message: msg,
                  });
              }
            }
            const attachmentSuccessCount = attachmentResults.filter((a) => a.ok).length;
            const textOk = !requestedText || !!insert.ok;
            const attachmentsOk = attachmentResults.length === 0 || attachmentSuccessCount === attachmentResults.length;
            const ok = !!(textOk && attachmentsOk);
            if (requestedText && !insert.ok && insert.textPresent) {
              warnings.push(insert.error || 'Text may be present but unverified. Review before sending.');
            }
            if (attachmentResults.length > 0 && attachmentSuccessCount > 0 && attachmentSuccessCount < attachmentResults.length) {
              warnings.push('Some attachments were inserted; others failed.');
            }
            const hasExplicitAttachmentFailure = attachmentResults.some((result) => result.status === "failed");
            const hasPendingAttachment = attachmentResults.some((result) => result.status === "pending" || result.status === "attempted");
            const attachmentError = hasExplicitAttachmentFailure
              ? 'Some attachments were rejected by the destination.'
              : hasPendingAttachment
                ? 'Attachment insertion was attempted, but destination acceptance could not yet be verified.'
                : 'Some attachments could not be inserted.';
            const error = ok
              ? undefined
              : (!textOk
                  ? (insert.error ?? 'Text insertion failed.')
                  : (attachmentsOk ? undefined : attachmentError));
            finishResponse({
              operationId: payload.operationId,
              ok,
              platform: adapter.id,
              textInserted: !!requestedText && (!!insert.ok || !!insert.textPresent),
              attachments: attachmentResults,
              warnings,
              error,
            });
          } catch (e) {
            finishResponse({
              operationId: payload.operationId,
              ok: false,
              platform: adapter.id,
              textInserted: false,
              attachments: [],
              warnings: [],
              error: e instanceof Error ? e.message : "Transfer failed.",
            });
          } finally {
            activeTransferOperationId = null;
            // Restore original detectEditor if we overrode it
            if (originalDetectEditor) {
              adapter.detectEditor = originalDetectEditor;
            }
          }
        })();
        return true;
      }
    };
    browser.runtime.onMessage.addListener(listener);
    page.__copynextCleanup = () => {
      try {
        browser.runtime.onMessage.removeListener(listener);
      } catch {
        /* old extension context */
      }
      deactivatePageFeatures();
    };
    ctx.onInvalidated(page.__copynextCleanup);
    // Content scripts cannot read restricted TRUSTED_CONTEXTS storage directly.
    // Ask the service worker for consent metadata only; no page content crosses
    // this handshake.
    void browser.runtime.sendMessage({ type: "GET_PRIVACY_CONSENT" }).then((response: any) => {
      ensureAttachmentRetention().setEnabled(response?.attachmentRetentionEnabled === true);
      if (hasCurrentPrivacyConsent(response?.state ?? null)) activatePageFeatures();
    }).catch(() => {});
  },
});
