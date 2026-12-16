export type DroppedUrlCandidate = {
  url: string;
  filename?: string;
};

export type DroppedTransferData = {
  files: File[];
  urls: DroppedUrlCandidate[];
};

function supportedUrl(value: string): boolean {
  return /^(?:https?|blob|data):/i.test(value.trim());
}

function safeDataTransferValue(dataTransfer: Pick<DataTransfer, 'getData'>, type: string): string {
  try {
    return dataTransfer.getData(type) || '';
  } catch {
    return '';
  }
}

function parseDownloadUrl(value: string): DroppedUrlCandidate | null {
  const match = value.match(/^([^:]+):([^:]*):(.*)$/s);
  const url = match?.[3]?.trim();
  if (!url || !supportedUrl(url)) return null;
  const filename = match?.[2]?.trim();
  return { url, ...(filename ? { filename } : {}) };
}

function addCandidate(target: DroppedUrlCandidate[], candidate: DroppedUrlCandidate | null): void {
  if (!candidate || !supportedUrl(candidate.url)) return;
  if (target.some((entry) => entry.url === candidate.url)) return;
  target.push({ url: candidate.url.trim(), ...(candidate.filename ? { filename: candidate.filename } : {}) });
}

function parseUriList(value: string): DroppedUrlCandidate[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && supportedUrl(line))
    .map((url) => ({ url }));
}

/**
 * Extracts only browser-provided file objects and explicit file/image URLs.
 * Arbitrary dragged text and HTML are intentionally ignored.
 */
export function extractDroppedTransfer(dataTransfer: DataTransfer): DroppedTransferData {
  const files: File[] = [];
  const seenFiles = new Set<File>();
  for (const file of Array.from(dataTransfer.files || [])) {
    if (file && !seenFiles.has(file)) {
      seenFiles.add(file);
      files.push(file);
    }
  }
  for (const item of Array.from(dataTransfer.items || [])) {
    if (item.kind !== 'file') continue;
    const file = item.getAsFile();
    if (file && !seenFiles.has(file)) {
      seenFiles.add(file);
      files.push(file);
    }
  }

  const urls: DroppedUrlCandidate[] = [];
  addCandidate(urls, parseDownloadUrl(safeDataTransferValue(dataTransfer, 'DownloadURL')));
  for (const candidate of parseUriList(safeDataTransferValue(dataTransfer, 'text/uri-list'))) addCandidate(urls, candidate);
  const plain = safeDataTransferValue(dataTransfer, 'text/plain').trim();
  if (supportedUrl(plain)) addCandidate(urls, { url: plain });
  return { files, urls };
}

export function hasDroppedFileOrAsset(dataTransfer: DataTransfer): boolean {
  const types = Array.from(dataTransfer.types || []).map((type) => type.toLowerCase());
  return dataTransfer.files.length > 0 || types.includes('files') || types.includes('downloadurl') || types.includes('text/uri-list') || types.includes('text/plain');
}
