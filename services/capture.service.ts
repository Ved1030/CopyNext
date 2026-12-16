import { sha256Hex } from '@/utils';
import { addItemWithBlobs } from '@/database';
import type { CapturePayload } from '@/types';
import { assertPrivacyConsent } from './privacy-consent';
import { extractDroppedTransfer, type DroppedTransferData, type DroppedUrlCandidate } from './drop-capture';

const MAX_DROPPED_FILE_BYTES = 25 * 1024 * 1024;
const MAX_DROPPED_BATCH_BYTES = 50 * 1024 * 1024;

export type DroppedFileRecord = { file: File; sourceUrl?: string };
export type DroppedFileResolver = (candidate: DroppedUrlCandidate) => Promise<DroppedFileRecord>;

async function saveFileRecordsToCollection(collectionId: string, records: DroppedFileRecord[], options: { deduplicate: boolean; enforceLimits: boolean; sourcePlatform: string }): Promise<{ saved: number; skippedDuplicates: number; failed: string[] }> {
  await assertPrivacyConsent();
  const seen = new Set<string>();
  let totalBytes = 0;
  let saved = 0;
  let skippedDuplicates = 0;
  const failed: string[] = [];
  for (const record of records) {
    const file = record.file;
    if (options.enforceLimits && file.size > MAX_DROPPED_FILE_BYTES) {
      failed.push(`${file.name || 'Dropped file'} exceeds the 25 MB file limit.`);
      continue;
    }
    if (options.enforceLimits && totalBytes + file.size > MAX_DROPPED_BATCH_BYTES) {
      failed.push(`${file.name || 'Dropped file'} exceeds the 50 MB drop limit.`);
      continue;
    }
    const checksum = await sha256Hex(file);
    const key = `${checksum}:${file.size}`;
    if (options.deduplicate && seen.has(key)) {
      skippedDuplicates++;
      continue;
    }
    seen.add(key);
    const isImage = (file.type || '').startsWith('image/');
    await addItemWithBlobs(collectionId, {
      type: isImage ? 'image' : 'file',
      content: '',
      sourcePlatform: options.sourcePlatform,
      ...(record.sourceUrl ? { sourceUrl: record.sourceUrl } : {}),
    }, [{ filename: file.name || 'dropped-file', mimeType: file.type || 'application/octet-stream', blob: file, checksum }]);
    totalBytes += file.size;
    saved++;
  }
  return { saved, skippedDuplicates, failed };
}
export async function saveCaptureToCollection(collectionId: string, capture: CapturePayload) {
  await assertPrivacyConsent();
  const attachments = [] as Array<{ filename: string; mimeType: string; blob: Blob; checksum?: string }>;
  for (const a of (capture.attachments || [])) {
    if (a.status === 'unavailable' || !a.dataBase64) throw new Error('Original attachment bytes are unavailable. Use Add files.');
    const bin = atob(a.dataBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    attachments.push({ filename: a.filename, mimeType: a.mimeType, blob: new Blob([bytes], { type: a.mimeType || 'application/octet-stream' }), checksum: a.checksum });
  }
  const { attachments: _atts, ...payload } = capture;
  return await addItemWithBlobs(collectionId, payload, attachments);
}

export async function saveFilesToCollection(collectionId: string, files: FileList | File[], _sourceUrl?: string) {
  const arr = Array.from(files as any as File[]);
  const result = await saveFileRecordsToCollection(collectionId, arr.map((file) => ({ file })), { deduplicate: false, enforceLimits: false, sourcePlatform: 'local' });
  return { saved: result.saved };
}

export async function saveDroppedTransferToCollection(collectionId: string, dataTransfer: DataTransfer, resolveUrl?: DroppedFileResolver, sourceUrl?: string, sourcePlatform = 'generic') {
  const extracted: DroppedTransferData = extractDroppedTransfer(dataTransfer);
  const records: DroppedFileRecord[] = extracted.files.map((file) => ({ file, sourceUrl }));
  const inaccessible: string[] = [];
  if (!records.length && extracted.urls.length) {
    if (!resolveUrl) {
      inaccessible.push('The dropped website attachment did not expose original file bytes to the extension.');
    } else {
      for (const candidate of extracted.urls) {
        try {
          records.push(await resolveUrl(candidate));
        } catch (error) {
          inaccessible.push(error instanceof Error ? error.message : `Could not access ${candidate.filename || 'the dropped asset'}.`);
        }
      }
    }
  }
  if (!records.length) {
    throw new Error(inaccessible[0] || 'No accessible file or image bytes were provided by the drop.');
  }
  const result = await saveFileRecordsToCollection(collectionId, records, { deduplicate: true, enforceLimits: true, sourcePlatform });
  return { ...result, inaccessible };
}
