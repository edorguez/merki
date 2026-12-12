import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { useSession, signOut } from '../lib/auth-client';
import { apiGet, clearSessionTokenCache } from '../services/api';
import { deleteAccount as deleteAccountRequest } from '../services/accountService';
import { clearAllLocalData } from '../lib/local/cleanup';
import { useCartStore } from './cartStore';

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

interface AuthProfileState {
  sessionUserId: string | null;
  internalUserId: string | null;
  backendName: string | null;
  premiumData: PremiumData | null;
  inFlightForUserId: string | null;
  ensureProfileLoaded: (sessionUser: { id: string } & Record<string, unknown>) => void;
  reset: () => void;
}

// Shared across all screens, AdBanner, and useInterstitialAd so GET /auth/me
// runs once per session instead of repeating on every component mount.
const useAuthProfileStore = create<AuthProfileState>((set, get) => ({
  sessionUserId: null,
  internalUserId: null,
  backendName: null,
  premiumData: null,
  inFlightForUserId: null,

  ensureProfileLoaded: sessionUser => {
    const userId = sessionUser.id;
    const state = get();

    // Session switched (login / logout / guest migration): drop cached token
    // and previous user's profile once.
    if (state.sessionUserId !== userId) {
      clearSessionTokenCache();
      set({
        sessionUserId: userId,
        internalUserId: null,
        backendName: null,
        premiumData: null,
        inFlightForUserId: null,
      });
    }

    const current = get();
    if (current.premiumData !== null || current.inFlightForUserId === userId) {
      return;
    }

    set({ inFlightForUserId: userId });

    apiGet<{ success: boolean; data: GetMeData }>('/auth/me')
      .then(res => {
        if (get().sessionUserId !== userId) return;
        set({
          internalUserId: res.data.userId,
          backendName: res.data.name || null,
          premiumData: {
            isPremium: res.data.isPremium,
            premiumUntil: res.data.premiumUntil,
          },
          inFlightForUserId: null,
        });
      })
      .catch(() => {
        if (get().sessionUserId !== userId) return;
        set({
          internalUserId: userId,
          backendName: null,
          premiumData: {
            isPremium: sessionUser.isPremium === true,
            premiumUntil: sessionUser.premiumUntil as string | null | undefined,
          },
          inFlightForUserId: null,
        });
      });
  },

  reset: () => {
    clearSessionTokenCache();
    set({
      sessionUserId: null,
      internalUserId: null,
      backendName: null,
      premiumData: null,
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
  const ensureProfileLoaded = useAuthProfileStore(state => state.ensureProfileLoaded);
  const resetProfile = useAuthProfileStore(state => state.reset);

  const sessionUser = session?.user as ({ id: string } & Record<string, unknown>) | undefined;
  const activeSessionUserId = sessionUser?.id ?? null;

  useEffect(() => {
    if (sessionUser) {
      ensureProfileLoaded(sessionUser);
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

  const handleLogout = async () => {
    resetProfile();
    await signOut();
  };

  const handleDeleteAccount = async () => {
    if (!session?.user) return;
    await deleteAccountRequest();
    resetProfile();
    await signOut().catch(() => {});
    await clearAllLocalData();
    useCartStore.setState({
      carts: [],
      activeCartId: null,
      isLoading: false,
      pendingSyncCount: 0,
      lastSyncedAt: null,
    });
  };

  return {
    user,
    isLoading: isPending,
    premiumResolved,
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
