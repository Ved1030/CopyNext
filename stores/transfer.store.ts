import { create } from 'zustand';

interface TransferState {
  mode: 'append' | 'replace';
  format: 'original' | 'formatted' | 'markdown';
  formatOptions: { includeSourceTitle: boolean; includeSourceUrl: boolean; includeMessageRoles: boolean; includeAttachmentDescriptions: boolean; customContextInstruction: string; };
  selectedItemIds: Record<string, boolean>;
  isTransferring: boolean;
  lastResult: string | null;
  setMode: (m: 'append' | 'replace') => void;
  setFormat: (f: 'original' | 'formatted' | 'markdown') => void;
  setFormatOptions: (patch: Partial<TransferState['formatOptions']>) => void;
  toggleItem: (id: string) => void;
  clearSelection: () => void;
  selectAll: (itemIds: string[]) => void;
  deselectAll: () => void;
  setIsTransferring: (v: boolean) => void;
  setLastResult: (v: string | null) => void;
}

export function getSelectedItemIds(itemIds: string[], selectedItemIds: Record<string, boolean>): string[] {
  return itemIds.filter((id) => selectedItemIds[id] === true);
}

export const useTransferStore = create<TransferState>((set) => ({
  mode: 'append',
  format: 'original',
  formatOptions: { includeSourceTitle: false, includeSourceUrl: false, includeMessageRoles: false, includeAttachmentDescriptions: false, customContextInstruction: '' },
  selectedItemIds: {},
  isTransferring: false,
  lastResult: null,
  setMode: (mode) => set({ mode }),
  setFormat: (format) => set({ format }),
  setFormatOptions: (patch) => set((s) => ({ formatOptions: { ...s.formatOptions, ...patch } })),
  toggleItem: (id) => set((s) => ({ selectedItemIds: { ...s.selectedItemIds, [id]: !s.selectedItemIds[id] } })),
  clearSelection: () => set({ selectedItemIds: {} }),
  selectAll: (itemIds) => set({ selectedItemIds: Object.fromEntries(itemIds.map((id) => [id, true])) }),
  deselectAll: () => set({ selectedItemIds: {} }),
  setIsTransferring: (isTransferring) => set({ isTransferring }),
  setLastResult: (lastResult) => set({ lastResult }),
}));
