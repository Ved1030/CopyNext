import { browser } from "wxt/browser";
import { getAdapterForUrl } from "@/adapters";
import {
  inferFilenameFromUrl,
  guessMimeFromName,
} from "@/adapters/conversation-extractor";
import { CONNECTION_PROTOCOL } from "@/services/connection";
import { dataBase64ToBlob } from "@/utils";
import type { CapturePayload } from "@/types";
import { createSelectionConverter } from "@/utils/selection-markdown";

const turndown = createSelectionConverter();
let activeTransferOperationId: string | null = null;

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
      credentials: "include",
      signal: controller.signal,
    });
    if (!res.ok)
      return { ok: false, error: `Failed to fetch asset (${res.status}).` };
    if (Number(res.headers.get("content-length")) > 20 * 1024 * 1024)
      return {
        ok: false,
        error: "Asset too large (20MB limit). Use Add files.",
      };
    const blob = await res.blob();
    if (blob.size > 20 * 1024 * 1024)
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
  runAt: "document_idle",
  main(ctx) {
    const page = window as typeof window & { __copynextCleanup?: () => void };
    page.__copynextCleanup?.();
    // Retire the previous release's optional message-button observer on upgrade.
    const legacy = (window as any).__copynextMessageActionState;
    legacy?.observer?.disconnect();
    if (legacy?.timer !== undefined) clearTimeout(legacy.timer);
    delete (window as any).__copynextMessageActionState;
    document
      .querySelectorAll("[data-copynext-message-action]")
      .forEach((button) => button.remove());
    let savedSelection: Range | null = null;
    let savedField: {
      element: HTMLInputElement | HTMLTextAreaElement;
      start: number;
      end: number;
    } | null = null;
    let selectionUrl = location.href;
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
    document.addEventListener("selectionchange", rememberSelection);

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
      if (!message || typeof message !== "object") return;
      const adapter = getAdapterForUrl(location.href);

      if (message.type === "PING") {
        sendResponse({ ok: true, protocol: CONNECTION_PROTOCOL });
        return true;
      }

      if (message.type === "GET_PLATFORM_INFO") {
        const caps = adapter.getCapabilities();
        const info = {
          ok: true,
          platform: adapter.id,
          label: adapter.label,
          canInsertText: caps.canInsertText,
          canAttachFiles: caps.canAttachFiles,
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
            filename: string;
            mimeType: string;
            dataBase64: string;
          }>;
          mode: "append" | "replace";
        };
        if (
          (payload.expectedUrl && payload.expectedUrl !== location.href) ||
          (payload.expiresAt && Date.now() > payload.expiresAt)
        ) {
          sendResponse({
            ok: false,
            operationId: payload.operationId,
            platform: adapter.id,
            textInserted: false,
            attachments: [],
            warnings: [],
            error:
              "Destination changed or the transfer expired before insertion. Nothing was inserted.",
          });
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

        // Check for manually selected destination
        const manualDest = (window as any).__cliprelayManualDest;
        let originalDetectEditor: (() => HTMLElement | null) | null = null;
        if (
          manualDest &&
          manualDest.isConnected &&
          isValidManualTarget(manualDest)
        ) {
          // Override adapter's detectEditor to return the manual destination
          originalDetectEditor = adapter.detectEditor;
          adapter.detectEditor = () => manualDest;
        }

        activeTransferOperationId = payload.operationId;
        (async () => {
          try {
            let insert: { ok: boolean; error?: string } = { ok: true };
            if ((payload.text || "").trim().length > 0)
              insert = await adapter.insertText(payload.text, payload.mode);
            const warnings: string[] = [];
            const attachmentResults: Array<{
              itemId: string;
              ok: boolean;
              message: string;
              status?: "failed" | "attempted" | "verified";
            }> = [];
            if (payload.expectedUrl && payload.expectedUrl !== location.href) {
              sendResponse({
                operationId: payload.operationId,
                ok: false,
                platform: adapter.id,
                textInserted: !!payload.text && insert.ok,
                attachments: [],
                warnings,
                error:
                  "Destination changed during text insertion. No attachments were attempted.",
              });
              return;
            }
            if (!insert.ok && payload.attachments.length)
              warnings.push(
                "Attachments were not attempted because text insertion failed. Download and upload them manually.",
              );
            if (insert.ok && payload.attachments.length) {
              const files = payload.attachments.map(
                (a) =>
                  new File(
                    [dataBase64ToBlob(a.dataBase64, a.mimeType)],
                    a.filename,
                    { type: a.mimeType },
                  ),
              );
              try {
                const attRes = await adapter.attachFiles(files);
                for (const a of payload.attachments) {
                  const failed = attRes.failed.find(
                    (f) => f.name === a.filename,
                  );
                  attachmentResults.push({
                    itemId: a.filename,
                    ok: !failed && attRes.attached.includes(a.filename),
                    status:
                      failed || !attRes.attached.includes(a.filename)
                        ? "failed"
                        : "attempted",
                    message:
                      failed?.error ??
                      "Insertion attempted (not verified uploaded).",
                  });
                }
                if (!attRes.ok && attRes.error) warnings.push(attRes.error);
                if (attRes.preserved)
                  warnings.push(
                    `Preserved ${attRes.preserved} attachment(s) already present in the destination composer.`,
                  );
                warnings.push(
                  "Destination sites may upload files immediately after insertion.",
                );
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
            sendResponse({
              operationId: payload.operationId,
              ok: insert.ok && attachmentResults.every((a) => a.ok),
              platform: adapter.id,
              textInserted:
                (payload.text || "").trim().length > 0 ? insert.ok : false,
              attachments: attachmentResults,
              warnings,
              error: insert.error,
            });
          } catch (e) {
            sendResponse({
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
      document.removeEventListener("selectionchange", rememberSelection);
    };
    ctx.onInvalidated(page.__copynextCleanup);
  },
});
