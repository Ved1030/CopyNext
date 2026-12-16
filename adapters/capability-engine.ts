import type { PlatformId } from '@/types';
import { isWritableEditor, resolveComposerForPlatform } from './composer-resolver';

export type AttachmentCapability = 'file-input' | 'attachment-control' | 'drop-zone' | 'clipboard';

export interface DestinationCapabilities {
  editor: HTMLElement | null;
  writableText: boolean;
  richText: boolean;
  fileInputs: HTMLInputElement[];
  attachmentControls: HTMLElement[];
  dropZones: HTMLElement[];
  mechanisms: AttachmentCapability[];
  acceptsImages: boolean;
  acceptsDocuments: boolean;
  acceptsMultiple: boolean;
  enabled: boolean;
}

function roots(root: Document | ShadowRoot = document): Array<Document | ShadowRoot> {
  const result: Array<Document | ShadowRoot> = [root];
  for (const element of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    if (element.shadowRoot?.mode === 'open') result.push(...roots(element.shadowRoot));
    if (element.tagName.toLowerCase() === 'iframe') {
      try { const frame = element as HTMLIFrameElement; if (frame.contentDocument) result.push(...roots(frame.contentDocument)); } catch { /* cross-origin frame */ }
    }
  }
  return result;
}

/** Accessible document and open-shadow roots used by capture and transfer discovery. */
export function getAccessibleRoots(root: Document = document): Array<Document | ShadowRoot> {
  return roots(root);
}

function textOf(element: Element): string {
  return [element.getAttribute('aria-label'), element.getAttribute('title'), element.getAttribute('data-testid'), element.textContent]
    .filter(Boolean).join(' ').trim().toLowerCase();
}

function commonAncestor(a: Element, b: Element): HTMLElement | null {
  let current: Element | null = a;
  while (current) {
    if (current.contains(b)) return current as HTMLElement;
    current = current.parentElement;
  }
  return null;
}

function associated(editor: HTMLElement, element: HTMLElement): boolean {
  if (editor.contains(element) || element.contains(editor)) return true;
  const controlledId = element.getAttribute('aria-controls');
  if (controlledId) {
    const controlled = element.ownerDocument.getElementById(controlledId);
    if (controlled && (controlled.contains(editor) || controlled.querySelector('input[type="file"]'))) return true;
  }
  const editorForm = editor.closest('form');
  const elementForm = element.closest('form');
  if (editorForm && editorForm === elementForm) return true;
  const editorParent = editor.parentElement;
  const elementParent = element.parentElement;
  if (editorParent && editorParent === elementParent && editorParent !== editor.ownerDocument.body) return true;
  if (typeof editor.getBoundingClientRect !== 'function' || typeof element.getBoundingClientRect !== 'function') return false;
  const editorRect = editor.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  return editorRect.width > 0 && editorRect.height > 0 && elementRect.width > 0 && elementRect.height > 0 && Math.abs(editorRect.bottom - elementRect.top) < 240 && Math.abs(editorRect.left - elementRect.left) < 500;
}

function accepts(input: HTMLInputElement, files: File[]): boolean {
  const accept = input.getAttribute('accept') || '';
  if (!accept || !files.length) return true;
  const rules = accept.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
  return files.every((file) => rules.some((rule) => rule === '*/*' || (rule.endsWith('/*') && file.type.startsWith(rule.slice(0, -1))) || rule === file.type.toLowerCase() || rule.startsWith('.') && file.name.toLowerCase().endsWith(rule)));
}

function enabledFileInput(input: HTMLInputElement): boolean {
  return !input.disabled && !input.readOnly && !input.hasAttribute('disabled') && !input.hasAttribute('readonly');
}

export function resolveFileInputsForComposer(editor: HTMLElement | null, files: File[] = [], doc: Document = document, discoveredRoots?: Array<Document | ShadowRoot>): HTMLInputElement[] {
  if (!editor || !isWritableEditor(editor, { allowSearchFields: true })) return [];
  const rootList = discoveredRoots ?? roots(doc);
  const allInputs = rootList.flatMap((root) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')))
    .filter((input) => enabledFileInput(input) && associated(editor, input))
    .filter((input) => accepts(input, files));
  const controls = resolveAttachmentControls(editor, doc, rootList);
  const candidates = allInputs.length ? allInputs : rootList.flatMap((root) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')))
    .filter((input) => enabledFileInput(input) && accepts(input, files))
    .filter((input) => {
      const label = textOf(input);
      const relatedLabel = input.id ? Array.from(input.ownerDocument.querySelectorAll('label')).find((label) => label.getAttribute('for') === input.id)?.textContent || '' : '';
      const descriptor = `${label} ${relatedLabel}`.toLowerCase();
      if (/avatar|profile|cover|logo|account|resume/.test(descriptor)) return false;
      return controls.length > 0 && (!!input.getAttribute('accept') || /attach|upload|file|image|document|paperclip/.test(descriptor));
    });
  const scored = candidates.map((input) => {
    const label = textOf(input);
    let score = 0;
    if (editor.contains(input) || input.closest('form') === editor.closest('form')) score += 10;
    if (input.multiple) score += 3;
    if (/attach|upload|file|image|document|paperclip/.test(label)) score += 4;
    if (/avatar|profile|cover|logo|account|resume/.test(label)) score -= 10;
    if (controls.length) score += 2;
    return { input, score };
  }).sort((a, b) => b.score - a.score);
  return scored.filter((candidate) => candidate.score >= 0).map((candidate) => candidate.input);
}

export function resolveAttachmentControls(editor: HTMLElement | null, doc: Document = document, discoveredRoots?: Array<Document | ShadowRoot>): HTMLElement[] {
  if (!editor) return [];
  const rootList = discoveredRoots ?? roots(doc);
  return rootList.flatMap((root) => Array.from(root.querySelectorAll<HTMLElement>('button, [role="button"], [tabindex]')))
    .filter((element) => associated(editor, element))
    .filter((element) => {
      const label = textOf(element);
      return /attach|upload|paperclip|add file|add attachment|insert file|drop file/.test(label) && !/profile|avatar|cover|logo/.test(label);
    });
}

export function resolveDropZones(editor: HTMLElement | null, doc: Document = document, discoveredRoots?: Array<Document | ShadowRoot>): HTMLElement[] {
  if (!editor) return [];
  const rootList = discoveredRoots ?? roots(doc);
  return rootList.flatMap((root) => Array.from(root.querySelectorAll<HTMLElement>('[data-dropzone], [data-drop-zone], [role="region"], [aria-label*="drop" i]')))
    .filter((element) => associated(editor, element));
}

export function detectDestinationCapabilities(platform: PlatformId, doc: Document = document): DestinationCapabilities {
  const editor = resolveComposerForPlatform(platform, doc);
  const discoveredRoots = roots(doc);
  const fileInputs = resolveFileInputsForComposer(editor, [], doc, discoveredRoots);
  const attachmentControls = resolveAttachmentControls(editor, doc, discoveredRoots);
  const dropZones = resolveDropZones(editor, doc, discoveredRoots);
  const acceptsValues = fileInputs.map((input) => (input.getAttribute('accept') || '').toLowerCase()).join(',');
  return {
    editor,
    writableText: !!editor,
    richText: !!editor && (!!editor.isContentEditable || editor.getAttribute('contenteditable') === 'true'),
    fileInputs,
    attachmentControls,
    dropZones,
    mechanisms: [fileInputs.length ? 'file-input' : null, attachmentControls.length ? 'attachment-control' : null, dropZones.length ? 'drop-zone' : null, editor && typeof ClipboardEvent !== 'undefined' ? 'clipboard' : null].filter(Boolean) as AttachmentCapability[],
    acceptsImages: !acceptsValues || /image|\*/.test(acceptsValues),
    acceptsDocuments: !acceptsValues || /pdf|document|text|application|\*/.test(acceptsValues),
    acceptsMultiple: fileInputs.some((input) => input.multiple || input.hasAttribute('multiple')),
    enabled: !!editor && (!fileInputs.length || fileInputs.some((input) => !input.disabled)),
  };
}

export async function waitForDynamicFileInput(editor: HTMLElement, doc: Document, files: File[] = [], timeoutMs = 1200): Promise<HTMLInputElement[]> {
  const initialRoots = roots(doc);
  const controls = resolveAttachmentControls(editor, doc, initialRoots);
  if (!controls.length) return [];
  const before = new Set(initialRoots.flatMap((root) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]'))));
  for (const control of controls) {
    const found = await new Promise<HTMLInputElement[]>((resolve) => {
      let settled = false;
      let scanQueued = false;
      const finish = (value: HTMLInputElement[]) => { if (settled) return; settled = true; observer.disconnect(); clearTimeout(timer); resolve(value); };
      const scan = () => {
        scanQueued = false;
        const next = roots(doc).flatMap((root) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')))
          .filter((input) => !before.has(input) && enabledFileInput(input) && accepts(input, files));
        if (next.length) finish(next);
      };
      const observer = new MutationObserver(() => {
        if (scanQueued) return;
        scanQueued = true;
        queueMicrotask(scan);
      });
      for (const root of initialRoots) {
        const target = root.nodeType === 9 ? (root as Document).documentElement : root;
        if (target) observer.observe(target, { childList: true, subtree: true });
      }
      const timer = setTimeout(() => finish([]), timeoutMs);
      const MouseEventCtor = doc.defaultView?.MouseEvent ?? doc.defaultView?.Event ?? (globalThis as typeof globalThis & { MouseEvent?: typeof MouseEvent }).MouseEvent ?? Event;
      if (MouseEventCtor) control.dispatchEvent(new MouseEventCtor('click', { bubbles: true, cancelable: true, view: doc.defaultView }));
    });
    if (found.length) return found;
  }
  return [];
}
