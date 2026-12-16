import { describe, expect, it } from 'vitest';
import { extractDroppedTransfer, hasDroppedFileOrAsset } from '@/services/drop-capture';

function transfer(overrides: Partial<DataTransfer> = {}): DataTransfer {
  return {
    files: [] as unknown as FileList,
    items: [] as unknown as DataTransferItemList,
    types: [],
    getData: () => '',
    ...overrides,
  } as DataTransfer;
}

describe('drop capture data extraction', () => {
  it('keeps browser-provided files and does not turn arbitrary text into a file', () => {
    const file = new File(['pdf-bytes'], 'report.pdf', { type: 'application/pdf' });
    const result = extractDroppedTransfer(transfer({ files: [file] as unknown as FileList, getData: (type) => type === 'text/plain' ? 'some prompt text' : '' }));
    expect(result.files).toEqual([file]);
    expect(result.urls).toEqual([]);
  });

  it('reads DownloadURL and uri-list candidates without accepting unsafe schemes', () => {
    const result = extractDroppedTransfer(transfer({
      types: ['DownloadURL', 'text/uri-list'],
      getData: (type) => type === 'DownloadURL' ? 'application/pdf:report.pdf:https://files.example/report.pdf' : type === 'text/uri-list' ? '# comment\nblob:https://example.test/asset\njavascript:alert(1)' : '',
    }));
    expect(result.urls).toEqual([
      { url: 'https://files.example/report.pdf', filename: 'report.pdf' },
      { url: 'blob:https://example.test/asset' },
    ]);
  });

  it('deduplicates repeated URL representations', () => {
    const url = 'https://example.test/image.png';
    const result = extractDroppedTransfer(transfer({
      types: ['text/uri-list', 'text/plain'],
      getData: (type) => type === 'text/uri-list' ? url : type === 'text/plain' ? url : '',
    }));
    expect(result.urls).toEqual([{ url }]);
  });

  it('recognizes URL-only drags for temporary drop feedback', () => {
    expect(hasDroppedFileOrAsset(transfer({ types: ['text/uri-list'] }))).toBe(true);
    expect(hasDroppedFileOrAsset(transfer())).toBe(false);
  });
});
