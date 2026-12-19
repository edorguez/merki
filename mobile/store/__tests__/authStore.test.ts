import { Platform } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { useAuth, useAuthProfileStore, useIsPremium } from '../authStore';
import { createAppearanceStore } from '../appearanceStore';
import { useCartStore } from '../cartStore';
import { useSession, signOut } from '../../lib/auth-client';
import { apiGet, clearSessionTokenCache } from '../../services/api';
import { syncService } from '../../services/syncService';
import { clearAllLocalData } from '../../lib/local/cleanup';
import { disposeInterstitial } from '../../lib/interstitialManager';

jest.mock('../../lib/auth-client', () => ({
  useSession: jest.fn(),
  signOut: jest.fn(async () => undefined),
}));

jest.mock('../../services/api', () => ({
  apiGet: jest.fn(),
  clearSessionTokenCache: jest.fn(),
}));

jest.mock('../../services/accountService', () => ({
  deleteAccount: jest.fn(async () => undefined),
}));

jest.mock('../../services/syncService', () => ({
  syncService: {
    syncAll: jest.fn(async () => ({ synced: 0, failed: 0, serverVersions: {} })),
  },
}));

jest.mock('../../lib/local/cleanup', () => ({
  clearAllLocalData: jest.fn(async () => undefined),
}));

jest.mock('../../lib/interstitialManager', () => ({
  disposeInterstitial: jest.fn(),
}));

const mockedUseSession = useSession as jest.Mock;
const mockedSignOut = signOut as jest.Mock;
const mockedApiGet = apiGet as jest.Mock;
const mockedClearTokenCache = clearSessionTokenCache as jest.Mock;
const mockedSyncAll = syncService.syncAll as jest.Mock;
const mockedClearAllLocalData = clearAllLocalData as jest.Mock;
const mockedDisposeInterstitial = disposeInterstitial as jest.Mock;
const mockedGetNetworkState = Network.getNetworkStateAsync as jest.Mock;
const mockedDeleteSecureItem = SecureStore.deleteItemAsync as jest.Mock;

describe('authStore', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    useAuthProfileStore.getState().reset();
    useCartStore.setState({
      carts: [],
      activeCartId: null,
      idAliases: {},
      productIdAliases: {},
      isLoading: false,
      pendingSyncCount: 0,
      lastSyncedAt: null,
    });
    await AsyncStorage.clear();
  });

  describe('handleLogout()', () => {
    it('blocks logout when offline with Spanish error and does not wipe local data', async () => {
      mockedUseSession.mockReturnValue({
        data: { user: { id: 'ba-user-1', email: 'test@merki.app', isAnonymous: false } },
        isPending: false,
      });
      mockedApiGet.mockResolvedValue({
        success: true,
        data: { userId: 'uuid-1', name: 'Test', isPremium: false, isAnonymous: false },
      });
      mockedGetNetworkState.mockResolvedValueOnce({
        isConnected: false,
        isInternetReachable: false,
      });

      useCartStore.setState({
        carts: [
          {
            id: 'local_cart_1',
            name: 'Compra',
            supermarket: 'Excelsior',
            supermarketId: 'sup-1',
            products: [],
            totalBs: 0,
            totalUsd: 0,
            hasBudget: false,
            budgetBs: 0,
            budgetUsd: 0,
            createdAt: '2026-12-13T00:00:00Z',
          },
        ],
        activeCartId: 'local_cart_1',
      });

      const { result } = renderHook(() => useAuth());
      await waitFor(() => {
        expect(result.current.profileResolvedFromServer).toBe(true);
      });

      await expect(result.current.logout()).rejects.toThrow(
        'Necesitas conexión a internet para cerrar sesión'
      );

      expect(mockedSyncAll).not.toHaveBeenCalled();
      expect(mockedSignOut).not.toHaveBeenCalled();
      expect(mockedClearAllLocalData).not.toHaveBeenCalled();
      expect(mockedDeleteSecureItem).not.toHaveBeenCalled();
      expect(mockedDisposeInterstitial).not.toHaveBeenCalled();
      expect(useCartStore.getState().carts).toHaveLength(1);
    });

    it('flushes sync and clears account data while preserving appearance when online', async () => {
      mockedUseSession.mockReturnValue({
        data: { user: { id: 'ba-user-2', email: 'test2@merki.app', isAnonymous: false } },
        isPending: false,
      });
      mockedApiGet.mockResolvedValue({
        success: true,
        data: { userId: 'uuid-2', name: 'Test 2', isPremium: false, isAnonymous: false },
      });
      mockedGetNetworkState.mockResolvedValueOnce({
        isConnected: true,
        isInternetReachable: true,
      });

      useCartStore.setState({
        carts: [
          {
            id: 'cart-1',
            name: 'Compra',
            supermarket: 'Central',
            supermarketId: 'sup-1',
            products: [],
            totalBs: 100,
            totalUsd: 2,
            hasBudget: false,
            budgetBs: 0,
            budgetUsd: 0,
            createdAt: '2026-12-13T00:00:00Z',
          },
        ],
        activeCartId: 'cart-1',
        idAliases: { local_cart_1: 'cart-1' },
        productIdAliases: { local_prod_1: 'prod-1' },
        pendingSyncCount: 3,
      });

      const resetCartStoreSpy = jest.spyOn(useCartStore.getState(), 'reset');

      const { result } = renderHook(() => useAuth());
      await waitFor(() => {
        expect(result.current.profileResolvedFromServer).toBe(true);
      });

      mockedSignOut.mockImplementationOnce(async () => {
        mockedUseSession.mockReturnValue({ data: null, isPending: false });
      });

      await createAppearanceStore().getState().setDark(true);
      await act(async () => {
        await result.current.logout();
      });

      const relaunched = createAppearanceStore();
      await relaunched.getState().hydrate();
      expect(relaunched.getState().dark).toBe(true);
      expect(mockedSyncAll).toHaveBeenCalledWith('ba-user-2');
      expect(mockedSignOut).toHaveBeenCalledTimes(1);
      expect(mockedClearTokenCache).toHaveBeenCalled();
      expect(resetCartStoreSpy).toHaveBeenCalledTimes(1);
      expect(mockedClearAllLocalData).toHaveBeenCalledTimes(1);
      expect(AsyncStorage.removeItem).toHaveBeenCalledWith('@merki_cart_store');
      expect(mockedDeleteSecureItem).toHaveBeenCalledWith('merki.prev.identity');
      expect(mockedDisposeInterstitial).toHaveBeenCalledTimes(1);

      expect(useCartStore.getState().carts).toEqual([]);
      expect(useCartStore.getState().activeCartId).toBeNull();
      expect(useCartStore.getState().idAliases).toEqual({});
      expect(useCartStore.getState().productIdAliases).toEqual({});
      expect(useCartStore.getState().pendingSyncCount).toBe(0);
      expect(useAuthProfileStore.getState().sessionUserId).toBeNull();

      resetCartStoreSpy.mockRestore();
    });
  });

  describe('ensureProfileLoaded() & refreshProfile()', () => {
    it('keeps internalUserId null on offline fallback and resolves it on refreshProfile()', async () => {
      const sessionUser = { id: 'ba-user-3', isPremium: false };

      // First call fails (offline)
      mockedApiGet.mockRejectedValueOnce(new TypeError('Network request failed'));

      const firstResult = await useAuthProfileStore.getState().ensureProfileLoaded(sessionUser);

      expect(firstResult).toBeNull();
      expect(useAuthProfileStore.getState().internalUserId).toBeNull();
      expect(useAuthProfileStore.getState().profileResolvedFromServer).toBe(false);
      expect(useAuthProfileStore.getState().premiumData).toEqual({
        isPremium: false,
        premiumUntil: undefined,
      });

      // Subsequent refreshProfile() succeeds when back online
      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          userId: 'internal-uuid-3',
          name: 'Maria',
          isPremium: true,
          isAnonymous: false,
          premiumUntil: '2027-01-01T00:00:00Z',
        },
      });

      const secondResult = await useAuthProfileStore.getState().refreshProfile();

      expect(secondResult).toBe('internal-uuid-3');
      expect(useAuthProfileStore.getState().internalUserId).toBe('internal-uuid-3');
      expect(useAuthProfileStore.getState().profileResolvedFromServer).toBe(true);
      expect(useAuthProfileStore.getState().premiumData).toEqual({
        isPremium: true,
        premiumUntil: '2027-01-01T00:00:00Z',
      });
    });
  });

  describe('useIsPremium() (Locked Business Rule #8)', () => {
    const originalPlatformOS = Platform.OS;

    const setPlatformOS = (os: 'ios' | 'android') => {
      Object.defineProperty(Platform, 'OS', {
        value: os,
        configurable: true,
      });
    };

    afterEach(() => {
      Object.defineProperty(Platform, 'OS', {
        value: originalPlatformOS,
        configurable: true,
      });
    });

    it('returns { isPremium: false, isResolved: false } while /auth/me is pending on Android', () => {
      setPlatformOS('android');
      mockedUseSession.mockReturnValue({
        data: { user: { id: 'ba-pending', email: 'pending@merki.app', isAnonymous: false } },
        isPending: false,
      });
      // Keep /auth/me unresolved
      mockedApiGet.mockReturnValueOnce(new Promise(() => {}));

      const { result } = renderHook(() => useIsPremium());

      expect(result.current).toEqual({ isPremium: false, isResolved: false });
    });

    it('returns { isPremium: true, isResolved: true } on Android for active premium with future premiumUntil', async () => {
      setPlatformOS('android');
      const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      mockedUseSession.mockReturnValue({
        data: { user: { id: 'ba-prem-active', email: 'prem@merki.app', isAnonymous: false } },
        isPending: false,
      });
      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          userId: 'uuid-prem-active',
          name: 'Ana',
          isPremium: true,
          isAnonymous: false,
          premiumUntil: futureDate,
        },
      });

      const { result } = renderHook(() => useIsPremium());

      await waitFor(() => {
        expect(result.current.isResolved).toBe(true);
      });
      expect(result.current).toEqual({ isPremium: true, isResolved: true });
    });

    it('reverts to { isPremium: false, isResolved: true } on Android when premiumUntil is expired', async () => {
      setPlatformOS('android');
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      mockedUseSession.mockReturnValue({
        data: { user: { id: 'ba-prem-expired', email: 'exp@merki.app', isAnonymous: false } },
        isPending: false,
      });
      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          userId: 'uuid-prem-expired',
          name: 'Luis',
          isPremium: true,
          isAnonymous: false,
          premiumUntil: pastDate,
        },
      });

      const { result } = renderHook(() => useIsPremium());

      await waitFor(() => {
        expect(result.current.isResolved).toBe(true);
      });
      expect(result.current).toEqual({ isPremium: false, isResolved: true });
    });

    it('always returns { isPremium: false, isResolved: true } on iOS even for active premium users', async () => {
      setPlatformOS('ios');
      const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      mockedUseSession.mockReturnValue({
        data: { user: { id: 'ba-ios-prem', email: 'ios@merki.app', isAnonymous: false } },
        isPending: false,
      });
      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          userId: 'uuid-ios-prem',
          name: 'Carlos',
          isPremium: true,
          isAnonymous: false,
          premiumUntil: futureDate,
        },
      });

      const { result } = renderHook(() => useIsPremium());

      expect(result.current).toEqual({ isPremium: false, isResolved: true });
      await waitFor(() => {
        expect(useAuthProfileStore.getState().profileResolvedFromServer).toBe(true);
      });
      expect(result.current).toEqual({ isPremium: false, isResolved: true });
    });
  });
});
