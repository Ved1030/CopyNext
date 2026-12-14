import { describe, expect, it } from 'vitest';
import { formatBytes, safeFilename, isProbablyCode } from '@/utils/shared';

describe('utils', () => {
  it('formats bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
  });
  it('sanitizes filenames', () => {
    expect(safeFilename('a:b*.txt')).toBe('a_b_.txt');
  });
  it('detects code-ish text', () => {
    expect(isProbablyCode('function hi() {\n return 1;\n}')).toBe(true);
    expect(isProbablyCode('hello world')).toBe(false);
  });
});
