import { resolveAttachmentControls, resolveDropZones, resolveFileInputsForComposer, waitForDynamicFileInput } from './capability-engine';

export type AttachmentTransferContext = { operationId?: string; attachmentIds?: string[] };
export type AttachmentAttempt = { name: string; attachmentId?: string; strategy?: 'file-input' | 'drop-zone' | 'clipboard'; status: 'attempted' | 'verified' | 'pending' | 'failed'; error?: string };
export type AttachmentFailureCode = 'NO_WRITABLE_COMPOSER' | 'NO_ASSOCIATED_FILE_INPUT' | 'DYNAMIC_UPLOAD_CONTROL_UNRESOLVED' | 'ATTACHMENT_ACCEPTANCE_UNVERIFIED' | 'TRUSTED_GESTURE_REQUIRED' | 'ATTACHMENT_INSERTION_REJECTED';
export type AttachmentEngineResult = { ok: boolean; attached: string[]; attachedIds?: string[]; failed: Array<{ name: string; attachmentId?: string; error: string; code?: AttachmentFailureCode }>; attempts: AttachmentAttempt[]; preserved?: number; duplicateCount?: number; error?: string; code?: AttachmentFailureCode };

type Acknowledgement = { acknowledgedIndexes: number[]; rejectedIndexes: number[]; pendingIndexes: number[]; newEvidenceCount: number };

// A completed operation remains idempotent for the lifetime of this content
// script. A deliberate second transfer receives a new operation ID.
const operationLedger = new Map<string, Promise<AttachmentEngineResult>>();
const MAX_LEDGER_ENTRIES = 64;

function trace(event: string, details: Record<string, unknown>) {
  if (import.meta.env.DEV) console.debug('[ClipRelay attachment]', event, details);
}

function logicalId(file: File, index: number, context?: AttachmentTransferContext): string {
  const attachmentId = context?.attachmentIds?.[index] || `${index}:${file.name}`;
  return context?.operationId ? `${context.operationId}:${attachmentId}` : `local:${attachmentId}`;
}

function addFiles(input: HTMLInputElement, files: File[], operationId?: string): { names: string[]; preserved: number } {
  const existing = Array.from(input.files || []);
  const DataTransferCtor = (input.ownerDocument.defaultView as Window & { DataTransfer?: typeof DataTransfer } | null)?.DataTransfer ?? (globalThis as typeof globalThis & { DataTransfer?: typeof DataTransfer }).DataTransfer;
  if (!DataTransferCtor) {
    const combined = [...existing, ...files];
    try { Object.defineProperty(input, 'files', { configurable: true, value: combined }); } catch { /* browser always provides DataTransfer */ }
  } else {
    const data = new DataTransferCtor();
    existing.forEach((file) => data.items.add(file));
    files.forEach((file) => data.items.add(file));
    input.files = data.files;
  }
  // Native file selection uses change. Dispatching both input and change causes
  // some framework upload handlers to process one FileList twice.
  const EventCtor = input.ownerDocument.defaultView?.Event ?? Event;
  input.dispatchEvent(new EventCtor('change', { bubbles: true }));
  trace('file-input-dispatched', { operationId, preserved: existing.length, assigned: files.length, changeEvents: 1, inputEvents: 0 });
  return { names: Array.from(input.files || []).map((file) => file.name), preserved: existing.length };
}

function canAttemptFilePaste(editor: HTMLElement): boolean {
  const target = editor as HTMLElement & { onpaste?: ((event: ClipboardEvent) => unknown) | null };
  return !!target.onpaste || editor.isContentEditable || editor.getAttribute('contenteditable') === 'true' || editor.getAttribute('contenteditable') === '' || editor.getAttribute('role') === 'textbox';
}

function attachmentEvidence(doc: Document): string[] {
  const selectors = '[data-filename], [data-file-name], [data-testid*="file" i], [data-testid*="attachment" i], [aria-label], [title], [role="listitem"], [role="group"], [class*="file" i], [class*="attachment" i]';
  return Array.from(doc.querySelectorAll<HTMLElement>(selectors)).map((element) => [
    element.getAttribute('data-filename'), element.getAttribute('data-file-name'), element.getAttribute('aria-label'), element.getAttribute('title'), element.textContent?.slice(0, 320),
  ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean);
}

function evidenceMatchesFile(value: string, file: File): boolean {
  const name = file.name.toLowerCase();
  if (value.includes(name)) return true;
  const stem = name.replace(/\.[a-z0-9]{1,8}$/, '');
  const tokens = stem.split(/[^a-z0-9]+/i).filter((token) => token.length >= 3).slice(0, 4);
  if (tokens.length < 2) return false;
  return tokens.filter((token) => value.includes(token)).length >= Math.min(2, tokens.length);
}

function explicitRejection(evidence: string[], baseline: string[]): boolean {
  const before = new Map<string, number>();
  baseline.forEach((value) => before.set(value, (before.get(value) || 0) + 1));
  return evidence.some((value) => {
    const known = before.get(value) || 0;
    const rejection = /upload failed|failed to upload|unsupported file|file type|rejected|could not upload|couldn't upload|too large/.test(value);
    if (!rejection || known >= 1) return false;
    before.set(value, known + 1);
    return true;
  });
}

function newEvidence(baseline: string[], after: string[]): string[] {
  const counts = new Map<string, number>();
  baseline.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  const result: string[] = [];
  for (const value of after) {
    const count = counts.get(value) || 0;
    if (count > 0) counts.set(value, count - 1);
    else result.push(value);
  }
  return result;
}

async function waitForAcknowledgement(files: File[], baseline: string[], doc: Document, timeoutMs = 2500): Promise<Acknowledgement> {
  const acknowledged = new Set<number>();
  let rejected = false;
  let latestEvidenceCount = 0;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const evidence = attachmentEvidence(doc);
    const added = newEvidence(baseline, evidence);
    latestEvidenceCount = Math.max(latestEvidenceCount, added.length);
    if (explicitRejection(evidence, baseline)) rejected = true;
    // Consume occurrences one-to-one, so two deliberately selected files with
    // the same name remain distinct while nested card text does not fan out.
    for (const value of added) {
      const index = files.findIndex((file, candidateIndex) => !acknowledged.has(candidateIndex) && evidenceMatchesFile(value, file));
      if (index >= 0) acknowledged.add(index);
    }
    if (acknowledged.size === files.length || rejected) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const acknowledgedIndexes = [...acknowledged];
  const rejectedIndexes = rejected ? files.map((_, index) => index).filter((index) => !acknowledged.has(index)) : [];
  const pendingIndexes = files.map((_, index) => index).filter((index) => !acknowledged.has(index) && !rejectedIndexes.includes(index));
  return { acknowledgedIndexes, rejectedIndexes, pendingIndexes, newEvidenceCount: latestEvidenceCount };
}

function attemptsFor(files: File[], context: AttachmentTransferContext | undefined, strategy: AttachmentAttempt['strategy'], acknowledgement: Acknowledgement, inserted: boolean): AttachmentAttempt[] {
  return files.map((file, index) => {
    const acknowledged = acknowledgement.acknowledgedIndexes.includes(index);
    const rejected = acknowledgement.rejectedIndexes.includes(index);
    const pending = acknowledgement.pendingIndexes.includes(index);
    return { name: file.name, attachmentId: logicalId(file, index, context), strategy, status: acknowledged ? 'verified' : rejected ? 'failed' : (pending && inserted ? 'pending' : 'attempted'), error: acknowledged ? undefined : rejected ? 'Destination rejection was detected.' : 'Destination acknowledgement is pending or unavailable.' };
  });
}

function resultFor(files: File[], context: AttachmentTransferContext | undefined, strategy: AttachmentAttempt['strategy'], acknowledgement: Acknowledgement, inserted: boolean, preserved?: number): AttachmentEngineResult {
  const attempts = attemptsFor(files, context, strategy, acknowledgement, inserted);
  const attachedIndexes = inserted ? files.map((_, index) => index) : acknowledgement.acknowledgedIndexes;
  const attached = attachedIndexes.map((index) => files[index]!.name);
  const attachedIds = attachedIndexes.map((index) => logicalId(files[index]!, index, context));
  const failed = acknowledgement.rejectedIndexes.map((index) => ({ name: files[index]!.name, attachmentId: logicalId(files[index]!, index, context), error: 'The destination reported that the file was rejected.', code: 'ATTACHMENT_INSERTION_REJECTED' as const }));
  const verified = acknowledgement.acknowledgedIndexes.length === files.length;
  const code = verified ? undefined : failed.length ? 'ATTACHMENT_INSERTION_REJECTED' : 'ATTACHMENT_ACCEPTANCE_UNVERIFIED';
  return { ok: verified, attached, attachedIds, failed, preserved, duplicateCount: Math.max(0, acknowledgement.newEvidenceCount - files.length), error: verified ? undefined : failed.length ? 'The destination rejected one or more files.' : 'The attachment was inserted, but destination acknowledgement is still pending or unavailable.', code, attempts };
}

async function pasteFiles(editor: HTMLElement, files: File[], baseline: string[], doc: Document, context?: AttachmentTransferContext): Promise<AttachmentEngineResult> {
  const view = doc.defaultView as (Window & { DataTransfer?: typeof DataTransfer; ClipboardEvent?: typeof ClipboardEvent }) | null;
  const DataTransferCtor = view?.DataTransfer ?? (globalThis as typeof globalThis & { DataTransfer?: typeof DataTransfer }).DataTransfer;
  const ClipboardEventCtor = view?.ClipboardEvent ?? (globalThis as typeof globalThis & { ClipboardEvent?: typeof ClipboardEvent }).ClipboardEvent;
  if (!DataTransferCtor || !ClipboardEventCtor) return { ok: false, attached: [], failed: [], attempts: files.map((file, index) => ({ name: file.name, attachmentId: logicalId(file, index, context), strategy: 'clipboard', status: 'failed', error: 'File-bearing paste is unavailable in this browser context.' })), error: 'File-bearing paste is unavailable in this browser context.', code: 'NO_ASSOCIATED_FILE_INPUT' };
  const data = new DataTransferCtor();
  files.forEach((file) => data.items.add(file));
  editor.focus();
  editor.dispatchEvent(new ClipboardEventCtor('paste', { bubbles: true, cancelable: true, clipboardData: data }));
  trace('clipboard-dispatched', { operationId: context?.operationId, files: files.length, pasteEvents: 1 });
  const acknowledgement = await waitForAcknowledgement(files, baseline, doc);
  return resultFor(files, context, 'clipboard', acknowledgement, true);
}

async function performAttachmentTransfer(editor: HTMLElement | null, files: File[], doc: Document, context?: AttachmentTransferContext): Promise<AttachmentEngineResult> {
  if (!editor) return { ok: false, attached: [], failed: files.map((file, index) => ({ name: file.name, attachmentId: logicalId(file, index, context), error: 'No verified destination composer.', code: 'NO_WRITABLE_COMPOSER' })), attempts: files.map((file, index) => ({ name: file.name, attachmentId: logicalId(file, index, context), status: 'failed', error: 'No verified destination composer.' })), code: 'NO_WRITABLE_COMPOSER' };
  const baseline = attachmentEvidence(doc);
  let inputs = resolveFileInputsForComposer(editor, files, doc);
  if (!inputs.length) inputs = await waitForDynamicFileInput(editor, doc, files);
  // React destinations can replace a just-created input during a render. This
  // is discovery only; no second insertion is performed here.
  if (!inputs.length) inputs = resolveFileInputsForComposer(editor, files, doc);
  if (inputs.length) {
    const input = inputs.find((candidate) => candidate.multiple || files.length === 1) || inputs[0]!;
    trace('strategy-selected', { operationId: context?.operationId, strategy: 'file-input', inputCount: inputs.length, selectedInput: input.id || input.name || 'anonymous' });
    const result = addFiles(input, files, context?.operationId);
    const acknowledgement = await waitForAcknowledgement(files, baseline, doc);
    return resultFor(files, context, 'file-input', acknowledgement, true, result.preserved);
  }
  const dropZone = resolveDropZones(editor, doc)[0];
  if (dropZone) {
    const view = doc.defaultView as (Window & { DataTransfer?: typeof DataTransfer; DragEvent?: typeof DragEvent }) | null;
    const DataTransferCtor = view?.DataTransfer ?? (globalThis as typeof globalThis & { DataTransfer?: typeof DataTransfer }).DataTransfer;
    const DragEventCtor = view?.DragEvent ?? (globalThis as typeof globalThis & { DragEvent?: typeof DragEvent }).DragEvent;
    if (DataTransferCtor && DragEventCtor) {
      const data = new DataTransferCtor();
      files.forEach((file) => data.items.add(file));
      for (const type of ['dragenter', 'dragover', 'drop']) dropZone.dispatchEvent(new DragEventCtor(type, { bubbles: true, cancelable: true, dataTransfer: data }));
      trace('drop-dispatched', { operationId: context?.operationId, files: files.length, dropEvents: 3 });
      const acknowledgement = await waitForAcknowledgement(files, baseline, doc);
      return resultFor(files, context, 'drop-zone', acknowledgement, true);
    }
  }
  if (canAttemptFilePaste(editor)) return pasteFiles(editor, files, baseline, doc, context);
  const controls = resolveAttachmentControls(editor, doc);
  const code = controls.length ? 'TRUSTED_GESTURE_REQUIRED' : 'NO_ASSOCIATED_FILE_INPUT';
  const message = controls.length ? 'The destination exposes an attachment control, but Chrome requires a trusted user gesture for its file picker. Use the destination attachment button and choose the files manually.' : 'No composer-associated upload mechanism was found.';
  return { ok: false, attached: [], failed: files.map((file, index) => ({ name: file.name, attachmentId: logicalId(file, index, context), error: message, code })), attempts: files.map((file, index) => ({ name: file.name, attachmentId: logicalId(file, index, context), status: 'failed', error: message })), error: message, code };
}

export function attachFilesWithCapabilities(editor: HTMLElement | null, files: File[], doc: Document = document, context?: AttachmentTransferContext): Promise<AttachmentEngineResult> {
  const operationId = context?.operationId;
  if (operationId) {
    const existing = operationLedger.get(operationId);
    if (existing) {
      trace('duplicate-operation-blocked', { operationId, files: files.length });
      return existing;
    }
  }
  const work = performAttachmentTransfer(editor, files, doc, context);
  if (operationId) {
    operationLedger.set(operationId, work);
    while (operationLedger.size > MAX_LEDGER_ENTRIES) operationLedger.delete(operationLedger.keys().next().value as string);
  }
  return work;
}
