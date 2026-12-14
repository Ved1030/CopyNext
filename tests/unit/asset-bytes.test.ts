import { describe, expect, it } from 'vitest';
import { blobToDataBase64, dataBase64ToBlob, sha256Hex } from '@/utils';

describe('original attachment bytes', () => {
  it('round-trips image bytes without converting them to a screenshot', async () => {
    const original = new Blob([new Uint8Array([0, 137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
    const restored = dataBase64ToBlob(await blobToDataBase64(original), original.type);
    expect(restored.type).toBe('image/png');
    expect(new Uint8Array(await restored.arrayBuffer())).toEqual(new Uint8Array(await original.arrayBuffer()));
  });

  it('round-trips PDF bytes and provides a stable content checksum', async () => {
    const original = new Blob([new TextEncoder().encode('%PDF-1.7 original bytes')], { type: 'application/pdf' });
    const restored = dataBase64ToBlob(await blobToDataBase64(original), original.type);
    expect(restored.type).toBe('application/pdf');
    expect(await sha256Hex(original)).toBe(await sha256Hex(restored));
  });
});
