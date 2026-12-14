import { create } from 'zustand';
import type { CollectionWithStats, ItemWithAttachments } from '@/types';

interface AppState {
  collections: CollectionWithStats[];
  selectedCollectionId: string | null;
  items: ItemWithAttachments[];
  search: string;
  loadingCollections: boolean;
  loadingItems: boolean;
  error: string | null;
  notice: string | null;
  setCollections: (c: CollectionWithStats[]) => void;
  setSelectedCollectionId: (id: string | null) => void;
  setItems: (items: ItemWithAttachments[]) => void;
  setSearch: (s: string) => void;
  setLoadingCollections: (v: boolean) => void;
  setLoadingItems: (v: boolean) => void;
  setError: (v: string | null) => void;
  setNotice: (v: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  collections: [],
  selectedCollectionId: null,
  items: [],
  search: '',
  loadingCollections: false,
  loadingItems: false,
  error: null,
  notice: null,
  setCollections: (collections) => set({ collections }),
  setSelectedCollectionId: (selectedCollectionId) => set({ selectedCollectionId }),
  setItems: (items) => set({ items }),
  setSearch: (search) => set({ search }),
  setLoadingCollections: (loadingCollections) => set({ loadingCollections }),
  setLoadingItems: (loadingItems) => set({ loadingItems }),
  setError: (error) => set({ error }),
  setNotice: (notice) => set({ notice }),
}));
