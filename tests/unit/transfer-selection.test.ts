import { describe, expect, it } from 'vitest';
import { getSelectedItemIds, useTransferStore } from '@/stores/transfer.store';

describe('transfer selection state', () => {
  it('starts empty and excludes unchecked or unrelated items', () => {
    const store = useTransferStore.getState();
    store.clearSelection();
    expect(useTransferStore.getState().selectedItemIds).toEqual({});
    store.toggleItem('current-1');
    expect(useTransferStore.getState().selectedItemIds['current-1']).toBe(true);
    expect(getSelectedItemIds(['current-1', 'current-2', 'unrelated'], useTransferStore.getState().selectedItemIds)).toEqual(['current-1']);
    store.clearSelection();
    expect(useTransferStore.getState().selectedItemIds).toEqual({});
  });

  it('clears selection when the active collection changes through the store action', () => {
    const store = useTransferStore.getState();
    store.toggleItem('old-collection-item');
    store.clearSelection();
    expect(useTransferStore.getState().selectedItemIds).toEqual({});
  });
});
