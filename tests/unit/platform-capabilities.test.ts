import { describe, expect, it } from 'vitest';
import { getAdapterForUrl } from '@/adapters/adapter-registry';

describe('platform identification does not veto runtime capabilities', () => {
  it('keeps Google Search on the shared attachment pipeline', () => {
    const adapter = getAdapterForUrl('https://www.google.com/');
    expect(adapter.id).toBe('google');
    expect(adapter.getCapabilities().canAttachFiles).toBe(true);
  });

  it('keeps unknown destinations on the shared attachment pipeline', () => {
    const adapter = getAdapterForUrl('https://unfamiliar.example/');
    expect(adapter.id).toBe('generic');
    expect(adapter.getCapabilities().canAttachFiles).toBe(true);
  });
});
