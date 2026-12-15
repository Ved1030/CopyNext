import type { PlatformId } from '@/types';
import { isWritableEditor, resolveComposerCandidates, getLastFocusedEditor } from './composer-resolver';
import { detectDestinationCapabilities, resolveAttachmentControls, resolveDropZones, resolveFileInputsForComposer } from './capability-engine';

function roots(root: Document | ShadowRoot): Array<Document | ShadowRoot> {
  const result: Array<Document | ShadowRoot> = [root];
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('*'))) if (element.shadowRoot?.mode === 'open') result.push(...roots(element.shadowRoot));
  return result;
}

function metadata(element: HTMLElement) {
  const style = element.ownerDocument.defaultView?.getComputedStyle?.(element);
  const rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : { width: 0, height: 0 };
  return { tag: element.tagName.toLowerCase(), role: element.getAttribute('role'), contenteditable: element.getAttribute('contenteditable'), ariaLabelPresent: !!element.getAttribute('aria-label'), placeholderPresent: !!element.getAttribute('placeholder'), dataAttributeNames: Array.from(element.attributes).map((attribute) => attribute.name).filter((name) => name.startsWith('data-')), visible: style?.display !== 'none' && style?.visibility !== 'hidden' && rect.width > 0 && rect.height > 0, connected: element.isConnected };
}

function rejectionReasons(element: HTMLElement): string[] {
  const reasons: string[] = [];
  if (!isWritableEditor(element, { allowSearchFields: true })) reasons.push('not-writable-or-disallowed');
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) reasons.push('hidden-or-inert-ancestor');
  if (element.closest('pre, code')) reasons.push('code-or-document-editor');
  if (element.getAttribute('contenteditable') === 'false' || element.getAttribute('aria-readonly') === 'true') reasons.push('read-only');
  if (element instanceof HTMLInputElement && element.type === 'password') reasons.push('password-field');
  return reasons;
}

export function getTransferDiagnostics(platform: PlatformId, doc: Document = document) {
  const candidates = roots(doc).flatMap((root) => Array.from(root.querySelectorAll<HTMLElement>('textarea, input, [contenteditable], [role="textbox"]')));
  const editors = resolveComposerCandidates(platform, doc);
  const focused = getLastFocusedEditor();
  const capabilities = detectDestinationCapabilities(platform, doc);
  const frames = Array.from(doc.querySelectorAll('iframe')).map((frame) => {
    try { return { accessible: !!frame.contentDocument, sameOrigin: !!frame.contentDocument, candidateCount: frame.contentDocument?.querySelectorAll('textarea, input, [contenteditable], [role="textbox"]').length ?? 0 }; } catch { return { accessible: false, sameOrigin: false, candidateCount: 0 }; }
  });
  return {
    version: 2,
    platformClass: platform,
    candidateCount: candidates.length,
    candidates: candidates.slice(0, 100).map((element) => ({ ...metadata(element), rejectionReasons: rejectionReasons(element), focused: element === focused })),
    selectedComposerCount: editors.length,
    selectedComposer: editors.length === 1 ? metadata(editors[0]!) : null,
    lastFocusedWritable: focused ? metadata(focused) : null,
    attachmentControls: resolveAttachmentControls(capabilities.editor, doc).length,
    fileInputs: capabilities.fileInputs.map((input) => ({ accept: input.getAttribute('accept') || '', multiple: input.multiple || input.hasAttribute('multiple'), hidden: !metadata(input).visible })),
    dropZones: resolveDropZones(capabilities.editor, doc).length,
    capabilities: { ...capabilities, editor: undefined, fileInputs: capabilities.fileInputs.length, attachmentControls: capabilities.attachmentControls.length, dropZones: capabilities.dropZones.length },
    accessibleFrames: frames,
  };
}
