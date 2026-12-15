import { resolveAttachmentControls, resolveDropZones, resolveFileInputsForComposer, waitForDynamicFileInput } from './capability-engine';

export type AttachmentAttempt = { name: string; status: 'attempted' | 'verified' | 'pending' | 'failed'; error?: string };
export type AttachmentFailureCode = 'NO_WRITABLE_COMPOSER' | 'NO_ASSOCIATED_FILE_INPUT' | 'DYNAMIC_UPLOAD_CONTROL_UNRESOLVED' | 'ATTACHMENT_ACCEPTANCE_UNVERIFIED' | 'TRUSTED_GESTURE_REQUIRED' | 'ATTACHMENT_INSERTION_REJECTED';
export type AttachmentEngineResult = { ok: boolean; attached: string[]; failed: Array<{ name: string; error: string; code?: AttachmentFailureCode }>; attempts: AttachmentAttempt[]; preserved?: number; error?: string; code?: AttachmentFailureCode };

function addFiles(input: HTMLInputElement, files: File[]): { names: string[]; preserved: number } {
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
  const EventCtor = input.ownerDocument.defaultView?.Event ?? Event;
  input.dispatchEvent(new EventCtor('input', { bubbles: true }));
  input.dispatchEvent(new EventCtor('change', { bubbles: true }));
  const names = Array.from(input.files || []).map((file) => file.name);
  return { names, preserved: existing.length };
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

function hasNewAcknowledgement(file: File, before: string[], after: string[]): boolean {
  const counts = new Map<string, number>();
  before.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  for (const value of after) {
    const count = counts.get(value) || 0;
    if (count > 0) { counts.set(value, count - 1); continue; }
    if (evidenceMatchesFile(value, file)) return true;
  }
  return false;
}

async function waitForAcknowledgement(files: File[], baseline: string[], doc: Document, timeoutMs = 2500): Promise<{ acknowledged: string[]; rejected: string[]; pending: string[] }> {
  const acknowledged = new Set<string>();
  let rejected = false;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const evidence = attachmentEvidence(doc);
    if (explicitRejection(evidence, baseline)) rejected = true;
    files.forEach((file) => { if (hasNewAcknowledgement(file, baseline, evidence)) acknowledged.add(file.name); });
    if (acknowledged.size === files.length || rejected) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { acknowledged: [...acknowledged], rejected: rejected ? files.filter((file) => !acknowledged.has(file.name)).map((file) => file.name) : [], pending: files.filter((file) => !acknowledged.has(file.name) && !rejected).map((file) => file.name) };
}

export async function attachFilesWithCapabilities(editor: HTMLElement | null, files: File[], doc: Document = document): Promise<AttachmentEngineResult> {
  if (!editor) return { ok: false, attached: [], failed: files.map((file) => ({ name: file.name, error: 'No verified destination composer.', code: 'NO_WRITABLE_COMPOSER' })), attempts: files.map((file) => ({ name: file.name, status: 'failed', error: 'No verified destination composer.' })), code: 'NO_WRITABLE_COMPOSER' };
  const baseline = attachmentEvidence(doc);
  let inputs = resolveFileInputsForComposer(editor, files, doc);
  if (!inputs.length) inputs = await waitForDynamicFileInput(editor, doc, files);
  if (inputs.length) {
    const input = inputs.find((candidate) => candidate.multiple || files.length === 1) || inputs[0]!;
    const result = addFiles(input, files);
    const acknowledgement = await waitForAcknowledgement(files, baseline, doc);
    const attached = files.filter((file) => result.names.includes(file.name) || acknowledgement.acknowledged.includes(file.name)).map((file) => file.name);
    const failed = acknowledgement.rejected.map((name) => ({ name, error: 'The destination reported that the file was rejected.' }));
    const verified = acknowledgement.acknowledged.length === files.length;
    const code = verified ? undefined : (failed.length ? 'ATTACHMENT_INSERTION_REJECTED' : 'ATTACHMENT_ACCEPTANCE_UNVERIFIED');
    return { ok: verified, attached, failed: failed.map((item) => ({ ...item, code })), preserved: result.preserved, error: verified ? undefined : (code === 'ATTACHMENT_INSERTION_REJECTED' ? 'The destination rejected one or more files.' : 'The attachment was inserted, but destination acknowledgement is still pending or unavailable.'), code, attempts: files.map((file) => ({ name: file.name, status: acknowledgement.acknowledged.includes(file.name) ? 'verified' : (failed.some((item) => item.name === file.name) ? 'failed' : (attached.includes(file.name) ? 'pending' : 'attempted')), error: acknowledgement.acknowledged.includes(file.name) ? undefined : (failed.some((item) => item.name === file.name) ? 'Destination rejection was detected.' : 'Upload acknowledgement is pending or unavailable.') })) };
  }
  const dropZone = resolveDropZones(editor, doc)[0];
  if (dropZone) {
    const data = new DataTransfer();
    files.forEach((file) => data.items.add(file));
    for (const type of ['dragenter', 'dragover', 'drop']) dropZone.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    const acknowledgement = await waitForAcknowledgement(files, baseline, doc);
    const verified = acknowledgement.acknowledged.length === files.length;
    return { ok: verified, attached: files.map((file) => file.name), failed: acknowledgement.rejected.map((name) => ({ name, error: 'The destination reported that the file was rejected.', code: 'ATTACHMENT_INSERTION_REJECTED' })), error: verified ? undefined : (acknowledgement.rejected.length ? 'The destination rejected one or more dropped files.' : 'Drop dispatched; destination acknowledgement is pending or unavailable.'), code: verified ? undefined : (acknowledgement.rejected.length ? 'ATTACHMENT_INSERTION_REJECTED' : 'ATTACHMENT_ACCEPTANCE_UNVERIFIED'), attempts: files.map((file) => ({ name: file.name, status: acknowledgement.acknowledged.includes(file.name) ? 'verified' : (acknowledgement.rejected.includes(file.name) ? 'failed' : 'pending'), error: acknowledgement.acknowledged.includes(file.name) ? undefined : 'Destination acknowledgement is pending or unavailable.' })) };
  }
  const controls = resolveAttachmentControls(editor, doc);
  const code = controls.length ? 'TRUSTED_GESTURE_REQUIRED' : 'NO_ASSOCIATED_FILE_INPUT';
  const message = controls.length ? 'The destination exposes an attachment control, but Chrome requires a trusted user gesture for its file picker. Use the destination attachment button and choose the files manually.' : 'No composer-associated upload mechanism was found.';
  return { ok: false, attached: [], failed: files.map((file) => ({ name: file.name, error: message, code })), attempts: files.map((file) => ({ name: file.name, status: 'failed', error: message })), error: message, code };
}
