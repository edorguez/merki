import { useCallback, useEffect } from 'react';
import { AppState, Platform, type NativeEventSubscription } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { useSession, signOut } from '../lib/auth-client';
import { apiGet, clearSessionTokenCache } from '../services/api';
import { deleteAccount as deleteAccountRequest } from '../services/accountService';
import { syncService } from '../services/syncService';
import { clearAllLocalData } from '../lib/local/cleanup';
import { disposeInterstitial } from '../lib/interstitialManager';
import { useCartStore } from './cartStore';

const CART_STORE_STORAGE_KEY = '@merki_cart_store';
const PREV_IDENTITY_KEY = 'merki.prev.identity';

interface AuthUser {
  id: string;
  userId?: string;
  email: string;
  isPremium: boolean;
  isAnonymous: boolean;
  premiumUntil?: string | null;
  name?: string | null;
  image?: string | null;
}

interface GetMeData {
  userId: string;
  name: string;
  isPremium: boolean;
  isAnonymous: boolean;
  premiumUntil?: string | null;
}

interface PremiumData {
  isPremium: boolean;
  premiumUntil?: string | null;
}

type SessionUserLike = { id: string } & Record<string, unknown>;

interface AuthProfileState {
  sessionUserId: string | null;
  internalUserId: string | null;
  backendName: string | null;
  premiumData: PremiumData | null;
  profileResolvedFromServer: boolean;
  inFlightForUserId: string | null;
  ensureProfileLoaded: (
    sessionUser: SessionUserLike,
    options?: { force?: boolean }
  ) => Promise<string | null>;
  refreshProfile: (force?: boolean) => Promise<string | null>;
  reset: () => void;
}

let lastSessionUser: SessionUserLike | null = null;
let inFlightPromise: Promise<string | null> | null = null;
let appStateSubscription: NativeEventSubscription | null = null;

function ensureAppStateListener(): void {
  if (appStateSubscription) return;

  appStateSubscription = AppState.addEventListener('change', state => {
    if (state === 'active' && lastSessionUser) {
      const profileState = useAuthProfileStore.getState();
      if (!profileState.profileResolvedFromServer) {
        void profileState.ensureProfileLoaded(lastSessionUser, { force: true });
      }
    }
  });
}

async function isNetworkOnline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return false;
  }
}

// Shared across all screens, AdBanner, and useInterstitialAd so GET /auth/me
// runs once per session instead of repeating on every component mount.
export const useAuthProfileStore = create<AuthProfileState>((set, get) => ({
  sessionUserId: null,
  internalUserId: null,
  backendName: null,
  premiumData: null,
  profileResolvedFromServer: false,
  inFlightForUserId: null,

  ensureProfileLoaded: (sessionUser, options = {}) => {
    const { force = false } = options;
    const userId = sessionUser.id;
    lastSessionUser = sessionUser;
    ensureAppStateListener();

    const state = get();

    // Session switched (login / logout / guest migration): drop cached token
    // and previous user's profile once.
    if (state.sessionUserId !== userId) {
      clearSessionTokenCache();
      inFlightPromise = null;
      set({
        sessionUserId: userId,
        internalUserId: null,
        backendName: null,
        premiumData: null,
        profileResolvedFromServer: false,
        inFlightForUserId: null,
      });
    }

    const current = get();
    if (current.inFlightForUserId === userId && inFlightPromise) {
      return inFlightPromise;
    }

    if (!force && current.premiumData !== null) {
      return Promise.resolve(current.internalUserId);
    }

    set({ inFlightForUserId: userId });

    const request = apiGet<{ success: boolean; data: GetMeData }>('/auth/me')
      .then(res => {
        if (get().sessionUserId !== userId) return null;
        set({
          internalUserId: res.data.userId,
          backendName: res.data.name || null,
          premiumData: {
            isPremium: res.data.isPremium,
            premiumUntil: res.data.premiumUntil,
          },
          profileResolvedFromServer: true,
          inFlightForUserId: null,
        });
        return res.data.userId;
      })
      .catch(() => {
        const latest = get();
        if (latest.sessionUserId !== userId) return null;
        if (latest.profileResolvedFromServer) {
          set({ inFlightForUserId: null });
          return latest.internalUserId;
        }
        // Offline fallback: do not assign Better Auth's string sessionUserId to
        // internalUserId so callers know the backend profile has not resolved yet.
        set({
          internalUserId: null,
          backendName: null,
          premiumData: {
            isPremium: sessionUser.isPremium === true,
            premiumUntil: sessionUser.premiumUntil as string | null | undefined,
          },
          profileResolvedFromServer: false,
          inFlightForUserId: null,
        });
        return null;
      })
      .finally(() => {
        if (inFlightPromise === request) {
          inFlightPromise = null;
        }
      });

    inFlightPromise = request;
    return request;
  },

  refreshProfile: async (force = false) => {
    const state = get();
    if (!lastSessionUser) return null;
    if (!force && state.profileResolvedFromServer) {
      return state.internalUserId;
    }
    return state.ensureProfileLoaded(lastSessionUser, { force: true });
  },

  reset: () => {
    clearSessionTokenCache();
    lastSessionUser = null;
    inFlightPromise = null;
    set({
      sessionUserId: null,
      internalUserId: null,
      backendName: null,
      premiumData: null,
      profileResolvedFromServer: false,
      inFlightForUserId: null,
    });
  },
}));

export function useAuth() {
  const { data: session, isPending } = useSession();
  const sessionUserId = useAuthProfileStore(state => state.sessionUserId);
  const internalUserId = useAuthProfileStore(state => state.internalUserId);
  const backendName = useAuthProfileStore(state => state.backendName);
  const premiumData = useAuthProfileStore(state => state.premiumData);
  const profileResolvedFromServer = useAuthProfileStore(state => state.profileResolvedFromServer);
  const ensureProfileLoaded = useAuthProfileStore(state => state.ensureProfileLoaded);
  const refreshProfileStore = useAuthProfileStore(state => state.refreshProfile);
  const resetProfile = useAuthProfileStore(state => state.reset);

  const sessionUser = session?.user as SessionUserLike | undefined;
  const activeSessionUserId = sessionUser?.id ?? null;

  useEffect(() => {
    if (sessionUser) {
      void ensureProfileLoaded(sessionUser);
    } else if (!isPending && sessionUserId !== null) {
      resetProfile();
    }
  }, [
    activeSessionUserId,
    isPending,
    sessionUserId,
    ensureProfileLoaded,
    resetProfile,
    sessionUser,
  ]);

  const profileMatchesSession =
    activeSessionUserId !== null && sessionUserId === activeSessionUserId;

  const user: AuthUser | null = session?.user
    ? {
        id: session.user.id,
        userId: profileMatchesSession ? (internalUserId ?? undefined) : undefined,
        email: session.user.email,
        isPremium: profileMatchesSession
          ? (premiumData?.isPremium ?? (session.user as Record<string, unknown>).isPremium === true)
          : (session.user as Record<string, unknown>).isPremium === true,
        isAnonymous: (session.user as Record<string, unknown>).isAnonymous === true,
        premiumUntil: profileMatchesSession ? premiumData?.premiumUntil : undefined,
        name: (profileMatchesSession ? backendName : null) ?? session.user.name,
        image: (session.user as Record<string, unknown>).image as string | null | undefined,
      }
    : null;

  // True once we know the user's premium status with certainty (from /auth/me
  // or a settled logged-out session). Until then, ad components must render
  // nothing so premium users never see a flash of ads.
  const premiumResolved =
    (profileMatchesSession && premiumData !== null) || (!isPending && !session?.user);

  const refreshProfile = useCallback(
    async (force?: boolean): Promise<string | null> => {
      if (sessionUser) {
        lastSessionUser = sessionUser;
      }
      return refreshProfileStore(force);
    },
    [refreshProfileStore, sessionUser]
  );

  const handleLogout = async () => {
    const online = await isNetworkOnline();
    if (!online) {
      throw new Error('Necesitas conexión a internet para cerrar sesión');
    }

    const currentUserId = session?.user?.id;
    await syncService.syncAll(currentUserId).catch(() => {});
    await signOut().catch(() => {});
    clearSessionTokenCache();
    useCartStore.getState().reset();
    await clearAllLocalData();
    await AsyncStorage.removeItem(CART_STORE_STORAGE_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(PREV_IDENTITY_KEY).catch(() => {});
    disposeInterstitial();
    resetProfile();
  };

  const handleDeleteAccount = async () => {
    if (!session?.user) return;
    await deleteAccountRequest();
    resetProfile();
    await signOut().catch(() => {});
    useCartStore.getState().reset();
    await clearAllLocalData();
    await AsyncStorage.removeItem(CART_STORE_STORAGE_KEY).catch(() => {});
    disposeInterstitial();
  };

  return {
    user,
    isLoading: isPending,
    premiumResolved,
    profileResolvedFromServer: profileMatchesSession && profileResolvedFromServer,
    refreshProfile,
    logout: handleLogout,
    deleteAccount: handleDeleteAccount,
  };
}

// Single source of truth for ad gating: a user is premium only while the flag
// is set AND premiumUntil (when present) is still in the future. `isResolved`
// is false while the premium status is still loading — ads must not render then.
export function useIsPremium(): { isPremium: boolean; isResolved: boolean } {
  const { user, premiumResolved } = useAuth();

  // iOS: premium is not part of the iOS app (no In-App Purchase), so the
  // entitlement is never applied here and ads always render. Premium is only
  // active on Android/web. See docs/ads.md.
  if (Platform.OS === 'ios') {
    return { isPremium: false, isResolved: true };
  }

  let isPremium = user?.isPremium === true;
  if (isPremium && user?.premiumUntil) {
    isPremium = new Date(user.premiumUntil).getTime() > Date.now();
  }

  return { isPremium, isResolved: premiumResolved };
}
