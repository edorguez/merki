import * as Network from 'expo-network';
import { syncService } from '../syncService';
import { ApiError, apiPost, getStoredSessionToken } from '../api';
import { syncQueue, type SyncQueueItem } from '../../lib/local/syncQueue';
import { cartRepository } from '../../lib/local/repositories/cartRepository';
import { supermarketRepository } from '../../lib/local/repositories/supermarketRepository';
import { useCartStore } from '../../store/cartStore';
import { SYNC_ACTIONS, SYNC_TABLES } from '../../types/sync';

jest.mock('../api', () => {
  const actual = jest.requireActual('../api');
  return {
    ...actual,
    apiPost: jest.fn(),
    getStoredSessionToken: jest.fn(),
  };
});

jest.mock('../../lib/local/syncQueue', () => ({
  syncQueue: {
    resetStuck: jest.fn(async () => undefined),
    getPending: jest.fn(async () => []),
    markSyncing: jest.fn(async () => undefined),
    markCompleted: jest.fn(async () => undefined),
    markFailed: jest.fn(async () => undefined),
    markPermanentlyFailed: jest.fn(async () => undefined),
    markPending: jest.fn(async () => undefined),
    clearCompleted: jest.fn(async () => undefined),
    clearFailed: jest.fn(async () => undefined),
    getPendingCount: jest.fn(async () => 0),
    getFailedCount: jest.fn(async () => 0),
    retryFailed: jest.fn(async () => undefined),
    enqueue: jest.fn(async () => 1),
  },
}));

jest.mock('../../lib/local/repositories/cartRepository', () => ({
  cartRepository: {
    getById: jest.fn(async () => null),
    markSynced: jest.fn(async () => undefined),
  },
}));

jest.mock('../../lib/local/repositories/cartProductRepository', () => ({
  cartProductRepository: {
    replaceId: jest.fn(async () => undefined),
  },
}));

jest.mock('../../lib/local/repositories/supermarketRepository', () => ({
  supermarketRepository: {
    replaceId: jest.fn(async () => undefined),
  },
}));

const mockedNetworkState = Network.getNetworkStateAsync as jest.Mock;
const mockedApiPost = apiPost as jest.Mock;
const mockedGetToken = getStoredSessionToken as jest.Mock;
const mockedQueue = syncQueue as jest.Mocked<typeof syncQueue>;
const mockedCartRepo = cartRepository as jest.Mocked<typeof cartRepository>;
const mockedSupermarketRepo = supermarketRepository as jest.Mocked<typeof supermarketRepository>;

function makeQueueItem(overrides: Partial<SyncQueueItem> = {}): SyncQueueItem {
  return {
    id: 1,
    tableName: SYNC_TABLES.CARTS,
    action: SYNC_ACTIONS.INSERT,
    localId: 'local_cart_1',
    payload: JSON.stringify({ name: 'Compra' }),
    status: 'pending',
    retryCount: 0,
    error: null,
    createdAt: '2026-12-13T10:00:00Z',
    ...overrides,
  };
}

describe('syncService', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await syncService.cancelAndWaitForSync();
    useCartStore.getState().reset();
    mockedNetworkState.mockResolvedValue({ isConnected: true, isInternetReachable: true });
    mockedGetToken.mockResolvedValue('valid-session-token');
  });

  it('skips syncAll() when offline without touching queue or incrementing retry_count', async () => {
    mockedNetworkState.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });

    const result = await syncService.syncAll('user-1');

    expect(result).toEqual({ synced: 0, failed: 0, serverVersions: {} });
    expect(mockedQueue.getPending).not.toHaveBeenCalled();
    expect(mockedQueue.markFailed).not.toHaveBeenCalled();
    expect(mockedApiPost).not.toHaveBeenCalled();
  });

  it('skips syncAll() when unauthenticated without incrementing retry_count', async () => {
    mockedGetToken.mockResolvedValueOnce(null);

    const result = await syncService.syncAll('user-1');

    expect(result).toEqual({ synced: 0, failed: 0, serverVersions: {} });
    expect(mockedQueue.getPending).not.toHaveBeenCalled();
    expect(mockedQueue.markFailed).not.toHaveBeenCalled();
    expect(mockedApiPost).not.toHaveBeenCalled();
  });

  it('quarantines malformed JSON poison-pill via markPermanentlyFailed while syncing valid ops and calls clearCompleted() (never clearFailed())', async () => {
    const poisonPill = makeQueueItem({ id: 10, localId: 'local_bad', payload: '{invalid-json' });
    const validOp = makeQueueItem({ id: 11, localId: 'local_good', payload: '{"name":"OK"}' });

    mockedQueue.getPending.mockResolvedValueOnce([poisonPill, validOp]);
    mockedApiPost.mockResolvedValueOnce({
      success: true,
      data: {
        results: [{ success: true }],
      },
    });

    const result = await syncService.syncAll('user-1');

    expect(result).toEqual({ synced: 1, failed: 1, serverVersions: {} });
    expect(mockedQueue.markPermanentlyFailed).toHaveBeenCalledWith(10, 'invalid_json');
    expect(mockedQueue.markSyncing).toHaveBeenCalledTimes(1);
    expect(mockedQueue.markSyncing).toHaveBeenCalledWith(11);
    expect(mockedQueue.markCompleted).toHaveBeenCalledWith(11);
    expect(mockedQueue.clearCompleted).toHaveBeenCalledTimes(1);
    expect(mockedQueue.clearFailed).not.toHaveBeenCalled();
  });

  it('retains failed dead-letter rows (never calls clearFailed()) when server rejects an op', async () => {
    const op = makeQueueItem({ id: 20, localId: 'local_err' });
    mockedQueue.getPending.mockResolvedValueOnce([op]);
    mockedApiPost.mockResolvedValueOnce({
      success: true,
      data: {
        results: [{ success: false, error: 'validation error' }],
      },
    });

    const result = await syncService.syncAll('user-1');

    expect(result).toEqual({ synced: 0, failed: 1, serverVersions: {} });
    expect(mockedQueue.markFailed).toHaveBeenCalledWith(20, 'validation error');
    expect(mockedQueue.clearFailed).not.toHaveBeenCalled();
    expect(mockedQueue.clearCompleted).not.toHaveBeenCalled();
  });

  it('runs a follow-up sync pass when syncAll() is called while another sync is in flight (needsResync)', async () => {
    let resolveFirstRequest!: (val: unknown) => void;
    const firstRequestPromise = new Promise(resolve => {
      resolveFirstRequest = resolve;
    });

    const op1 = makeQueueItem({ id: 30, localId: 'local_1' });
    const op2 = makeQueueItem({ id: 31, localId: 'local_2' });

    mockedQueue.getPending.mockResolvedValueOnce([op1]).mockResolvedValueOnce([op2]);
    mockedApiPost
      .mockReturnValueOnce(firstRequestPromise)
      .mockResolvedValueOnce({ success: true, data: { results: [{ success: true }] } });

    const firstCall = syncService.syncAll('user-1');
    // Trigger second call while first is still in flight
    const secondCall = syncService.syncAll('user-1');

    resolveFirstRequest({ success: true, data: { results: [{ success: true }] } });
    const [firstResult, secondResult] = await Promise.all([firstCall, secondCall]);

    // Both callers await the follow-up pass before resolving so logout/migration never race
    expect(firstResult).toEqual({ synced: 2, failed: 0, serverVersions: {} });
    expect(secondResult).toEqual(firstResult);
    expect(mockedApiPost).toHaveBeenCalledTimes(2);
    expect(mockedQueue.markCompleted).toHaveBeenCalledWith(30);
    expect(mockedQueue.markCompleted).toHaveBeenCalledWith(31);
  });

  it('discards stale in-flight responses when cancelAndWaitForSync() is called', async () => {
    let resolveInFlight!: (val: unknown) => void;
    const inFlight = new Promise(resolve => {
      resolveInFlight = resolve;
    });

    const op = makeQueueItem({ id: 40, localId: 'local_stale' });
    mockedQueue.getPending.mockResolvedValueOnce([op]);
    mockedApiPost.mockReturnValueOnce(inFlight);

    const syncPromise = syncService.syncAll('user-1');

    // Wait until apiPost has been invoked
    await new Promise<void>(resolve => setImmediate(() => resolve()));
    expect(mockedApiPost).toHaveBeenCalledTimes(1);

    const cancelPromise = syncService.cancelAndWaitForSync();

    resolveInFlight({
      success: true,
      data: { results: [{ success: true, serverVersion: { id: 'server-uuid-40' } }] },
    });

    await cancelPromise;
    const result = await syncPromise;

    expect(result).toEqual({ synced: 0, failed: 0, serverVersions: {} });
    expect(mockedQueue.markCompleted).not.toHaveBeenCalled();
    expect(mockedQueue.clearCompleted).not.toHaveBeenCalled();
  });

  describe('batch error classification (retry_count protection)', () => {
    it.each([
      ['TypeError network error', new TypeError('Network request failed')],
      ['ApiError(503)', new ApiError('Service Unavailable', 503)],
      ['ApiError(401)', new ApiError('Unauthorized', 401)],
    ])(
      'returns queued ops to pending via markPending() and NEVER calls markFailed() on %s',
      async (_label, error) => {
        const op1 = makeQueueItem({ id: 50, localId: 'local_t1' });
        const op2 = makeQueueItem({ id: 51, localId: 'local_t2' });
        mockedQueue.getPending.mockResolvedValueOnce([op1, op2]);
        mockedApiPost.mockRejectedValueOnce(error);

        const result = await syncService.syncAll('user-1');

        expect(result).toEqual({ synced: 0, failed: 0, serverVersions: {} });
        expect(mockedQueue.markPending).toHaveBeenCalledTimes(2);
        expect(mockedQueue.markPending).toHaveBeenNthCalledWith(1, 50);
        expect(mockedQueue.markPending).toHaveBeenNthCalledWith(2, 51);
        expect(mockedQueue.markFailed).not.toHaveBeenCalled();
        expect(mockedQueue.markPermanentlyFailed).not.toHaveBeenCalled();
        expect(mockedQueue.clearFailed).not.toHaveBeenCalled();
      }
    );

    it('calls markFailed() and never markPending() on non-transient 4xx batch error (ApiError(400))', async () => {
      const op1 = makeQueueItem({ id: 60, localId: 'local_400_1' });
      const op2 = makeQueueItem({ id: 61, localId: 'local_400_2' });
      mockedQueue.getPending.mockResolvedValueOnce([op1, op2]);
      mockedApiPost.mockRejectedValueOnce(new ApiError('Bad Request', 400));

      const result = await syncService.syncAll('user-1');

      expect(result).toEqual({ synced: 0, failed: 2, serverVersions: {} });
      expect(mockedQueue.markFailed).toHaveBeenCalledTimes(2);
      expect(mockedQueue.markFailed).toHaveBeenNthCalledWith(1, 60, 'Bad Request');
      expect(mockedQueue.markFailed).toHaveBeenNthCalledWith(2, 61, 'Bad Request');
      expect(mockedQueue.markPending).not.toHaveBeenCalled();
      expect(mockedQueue.clearFailed).not.toHaveBeenCalled();
    });
  });

  it('handles server returning fewer results than sent operations without crashing or dropping ops', async () => {
    const op1 = makeQueueItem({ id: 70, localId: 'local_short_1' });
    const op2 = makeQueueItem({ id: 71, localId: 'local_short_2' });
    const op3 = makeQueueItem({ id: 72, localId: 'local_short_3' });
    mockedQueue.getPending.mockResolvedValueOnce([op1, op2, op3]);
    mockedApiPost.mockResolvedValueOnce({
      success: true,
      data: {
        results: [{ success: true }],
      },
    });

    const result = await syncService.syncAll('user-1');

    expect(result).toEqual({ synced: 1, failed: 2, serverVersions: {} });
    expect(mockedQueue.markCompleted).toHaveBeenCalledTimes(1);
    expect(mockedQueue.markCompleted).toHaveBeenCalledWith(70);
    expect(mockedQueue.markFailed).toHaveBeenCalledTimes(2);
    expect(mockedQueue.markFailed).toHaveBeenNthCalledWith(1, 71, 'no result from server');
    expect(mockedQueue.markFailed).toHaveBeenNthCalledWith(2, 72, 'no result from server');
    expect(mockedQueue.clearCompleted).toHaveBeenCalledTimes(1);
    expect(mockedQueue.clearFailed).not.toHaveBeenCalled();
  });

  describe('handleServerVersion() reconciliation for CARTS INSERT', () => {
    it('reconciles cartId, replaces local_ supermarketId, and updates cartStore', async () => {
      useCartStore.setState({
        carts: [
          {
            id: 'local_cart_99',
            name: 'Mi Mercado',
            supermarket: 'Mi Mercado',
            supermarketId: 'local_sup_99',
            products: [],
            totalBs: 0,
            totalUsd: 0,
            hasBudget: false,
            budgetBs: 0,
            budgetUsd: 0,
            createdAt: '2026-12-13T10:00:00Z',
          },
        ],
        activeCartId: 'local_cart_99',
      });

      const reconcileSpy = jest.spyOn(useCartStore.getState(), 'reconcileCartId');

      const cartOp = makeQueueItem({
        id: 80,
        tableName: SYNC_TABLES.CARTS,
        action: SYNC_ACTIONS.INSERT,
        localId: 'local_cart_99',
        payload: JSON.stringify({ id: 'local_cart_99', newSupermarket: { name: 'Mi Mercado' } }),
      });

      mockedQueue.getPending.mockResolvedValueOnce([cartOp]);
      mockedCartRepo.getById.mockResolvedValueOnce({
        id: 'local_cart_99',
        supermarketId: 'local_sup_99',
        supermarketName: 'Mi Mercado',
        userId: 'user-1',
        isActive: true,
        hasBudget: false,
        budgetBs: 0,
        budgetUsd: 0,
        totalEstimatedBs: null,
        totalEstimatedUsd: null,
        createdAt: '2026-12-13T10:00:00Z',
        updatedAt: '2026-12-13T10:00:00Z',
        syncedAt: null,
        deletedAt: null,
        products: [],
      });
      mockedApiPost.mockResolvedValueOnce({
        success: true,
        data: {
          results: [
            {
              success: true,
              serverVersion: {
                id: 'server-cart-uuid-99',
                supermarketId: 'server-sup-uuid-99',
              },
            },
          ],
        },
      });

      const result = await syncService.syncAll('user-1');

      expect(result).toEqual({
        synced: 1,
        failed: 0,
        serverVersions: {
          local_cart_99: {
            id: 'server-cart-uuid-99',
            supermarketId: 'server-sup-uuid-99',
          },
        },
      });

      expect(mockedCartRepo.markSynced).toHaveBeenCalledWith(
        'local_cart_99',
        'server-cart-uuid-99',
        { supermarketId: 'server-sup-uuid-99' }
      );
      expect(mockedSupermarketRepo.replaceId).toHaveBeenCalledWith(
        'local_sup_99',
        'server-sup-uuid-99'
      );
      expect(reconcileSpy).toHaveBeenCalledWith(
        'local_cart_99',
        'server-cart-uuid-99',
        'server-sup-uuid-99'
      );

      // Verify cartStore state was actually reconciled
      const state = useCartStore.getState();
      expect(state.activeCartId).toBe('server-cart-uuid-99');
      expect(state.carts[0]?.id).toBe('server-cart-uuid-99');
      expect(state.carts[0]?.supermarketId).toBe('server-sup-uuid-99');
      expect(state.resolveCartId('local_cart_99')).toBe('server-cart-uuid-99');

      reconcileSpy.mockRestore();
    });

    it('skips supermarketRepository.replaceId() when cart already used a server supermarketId', async () => {
      const cartOp = makeQueueItem({
        id: 81,
        tableName: SYNC_TABLES.CARTS,
        action: SYNC_ACTIONS.INSERT,
        localId: 'local_cart_100',
        payload: JSON.stringify({ id: 'local_cart_100', supermarketId: 'existing-sup-uuid' }),
      });

      mockedQueue.getPending.mockResolvedValueOnce([cartOp]);
      mockedCartRepo.getById.mockResolvedValueOnce({
        id: 'local_cart_100',
        supermarketId: 'existing-sup-uuid',
        supermarketName: 'Excelsior',
        userId: 'user-1',
        isActive: true,
        hasBudget: false,
        budgetBs: 0,
        budgetUsd: 0,
        totalEstimatedBs: null,
        totalEstimatedUsd: null,
        createdAt: '2026-12-13T10:00:00Z',
        updatedAt: '2026-12-13T10:00:00Z',
        syncedAt: null,
        deletedAt: null,
        products: [],
      });
      mockedApiPost.mockResolvedValueOnce({
        success: true,
        data: {
          results: [
            {
              success: true,
              serverVersion: {
                id: 'server-cart-uuid-100',
                supermarketId: 'existing-sup-uuid',
              },
            },
          ],
        },
      });

      await syncService.syncAll('user-1');

      expect(mockedCartRepo.markSynced).toHaveBeenCalledWith(
        'local_cart_100',
        'server-cart-uuid-100',
        { supermarketId: 'existing-sup-uuid' }
      );
      expect(mockedSupermarketRepo.replaceId).not.toHaveBeenCalled();
    });

    it('keeps already-synced op completed and never calls markPending() if cartRepository.markSynced throws during handleServerVersion', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      const cartOp = makeQueueItem({
        id: 82,
        tableName: SYNC_TABLES.CARTS,
        action: SYNC_ACTIONS.INSERT,
        localId: 'local_cart_101',
        payload: JSON.stringify({ id: 'local_cart_101', supermarketId: 'existing-sup-uuid' }),
      });

      mockedQueue.getPending.mockResolvedValueOnce([cartOp]);
      mockedCartRepo.getById.mockResolvedValueOnce(null);
      mockedCartRepo.markSynced.mockRejectedValueOnce(
        new Error('UNIQUE constraint failed: carts.id')
      );
      mockedApiPost.mockResolvedValueOnce({
        success: true,
        data: {
          results: [
            {
              success: true,
              serverVersion: {
                id: 'server-cart-uuid-101',
                supermarketId: 'existing-sup-uuid',
              },
            },
          ],
        },
      });

      const result = await syncService.syncAll('user-1');

      expect(result).toEqual({
        synced: 1,
        failed: 0,
        serverVersions: {
          local_cart_101: {
            id: 'server-cart-uuid-101',
            supermarketId: 'existing-sup-uuid',
          },
        },
      });
      expect(mockedQueue.markCompleted).toHaveBeenCalledWith(82);
      expect(mockedQueue.clearCompleted).toHaveBeenCalledTimes(1);
      expect(mockedQueue.markPending).not.toHaveBeenCalled();
      expect(mockedQueue.markFailed).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });
});
