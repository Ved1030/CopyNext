import { sha256Hex, blobToDataBase64 } from '@/utils';
import { addItemWithBlobs } from '@/database';
import type { CapturePayload } from '@/types';
import { assertPrivacyConsent } from './privacy-consent';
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
  await assertPrivacyConsent();
  const arr = Array.from(files as any as File[]);
  let saved = 0;
  for (const file of arr) {
    const checksum = await sha256Hex(file);
    const isImage = (file.type || '').startsWith('image/');
    const payload: Omit<CapturePayload, 'attachments'> = {
      type: isImage ? 'image' : 'file',
      content: '',
      sourcePlatform: 'local',
    };
    await addItemWithBlobs(collectionId, payload, [{ filename: file.name, mimeType: file.type || 'application/octet-stream', blob: file, checksum }]);
    saved++;
  }
  return { saved };
}
