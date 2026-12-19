import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { showToast } from '@/lib/toast';

// This preference belongs to the installation and survives account changes.
const APPEARANCE_KEY = 'merki-appearance';

interface AppearanceState {
  dark: boolean;
  ready: boolean;
  hydrate: () => Promise<void>;
  setDark: (dark: boolean) => Promise<void>;
}

export function createAppearanceStore() {
  let writes = Promise.resolve();

  return create<AppearanceState>((set, get) => ({
    dark: false,
    ready: false,
    hydrate: async () => {
      if (get().ready) return;
      let dark = false;
      try {
        dark = (await AsyncStorage.getItem(APPEARANCE_KEY)) === 'dark';
      } catch {
        // A storage failure must never block launch.
      }
      if (!get().ready) set({ dark, ready: true });
    },
    setDark: dark => {
      set({ dark, ready: true });
      // Queue writes in tap order. Only warn if the latest choice failed.
      const pending = writes
        .then(() => AsyncStorage.setItem(APPEARANCE_KEY, dark ? 'dark' : 'light'))
        .catch(() => {
          if (writes === pending) {
            showToast.warning(
              'No se pudo guardar el tema. El cambio se mantendrá durante esta sesión.'
            );
          }
        });
      writes = pending;
      return pending;
    },
  }));
}

export const useAppearance = createAppearanceStore();
