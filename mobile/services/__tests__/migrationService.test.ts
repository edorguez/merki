import * as Network from 'expo-network';
import { migrationService } from '../migrationService';
import { getDb } from '../../lib/local/database';
import {
  cartRepository,
  type LocalCart,
  type LocalCartProduct,
} from '../../lib/local/repositories/cartRepository';
import { cartProductRepository } from '../../lib/local/repositories/cartProductRepository';
import { syncQueue } from '../../lib/local/syncQueue';
import { syncService } from '../syncService';
import { useCartStore } from '../../store/cartStore';
import { SYNC_ACTIONS, SYNC_TABLES } from '../../types/sync';

const mockRunAsync = jest.fn<
  Promise<{ changes: number; lastInsertRowId: number }>,
  [string, unknown[]?]
>(async () => ({ changes: 1, lastInsertRowId: 0 }));
const mockWithTransactionAsync = jest.fn(async (fn: () => Promise<void>) => fn());

jest.mock('../../lib/local/database', () => ({
  getDb: jest.fn(async () => ({
    runAsync: mockRunAsync,
    withTransactionAsync: mockWithTransactionAsync,
  })),
}));

jest.mock('../../lib/local/repositories/cartRepository', () => ({
  cartRepository: {
    getAll: jest.fn(async () => []),
  },
}));

jest.mock('../../lib/local/repositories/cartProductRepository', () => ({
  cartProductRepository: {
    getByCartId: jest.fn(async () => []),
  },
}));

jest.mock('../../lib/local/syncQueue', () => ({
  syncQueue: {
    rewriteUserId: jest.fn(async () => undefined),
    hasPendingOp: jest.fn(async () => false),
    enqueue: jest.fn(async () => undefined),
    getPendingCount: jest.fn(async () => 0),
  },
}));

jest.mock('../syncService', () => ({
  syncService: {
    syncAll: jest.fn(async () => ({ synced: 0, failed: 0, serverVersions: {} })),
  },
}));

const mockedNetworkState = Network.getNetworkStateAsync as jest.Mock;
const mockedGetDb = getDb as jest.Mock;
const mockedCartRepo = cartRepository as jest.Mocked<typeof cartRepository>;
const mockedProductRepo = cartProductRepository as jest.Mocked<typeof cartProductRepository>;
const mockedQueue = syncQueue as jest.Mocked<typeof syncQueue>;
const mockedSyncAll = syncService.syncAll as jest.Mock;

function makeLocalCart(overrides: Partial<LocalCart> = {}): LocalCart {
  return {
    id: 'local_cart_1',
    supermarketId: 'local_sup_1',
    supermarketName: 'Mi Mercado',
    userId: 'guest-1',
    isActive: true,
    hasBudget: true,
    budgetBs: 1500.5,
    budgetUsd: 25.1,
    totalEstimatedBs: 300,
    totalEstimatedUsd: 5,
    createdAt: '2026-12-13T10:00:00Z',
    updatedAt: '2026-12-13T10:05:00Z',
    syncedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

function makeLocalProduct(overrides: Partial<LocalCartProduct> = {}): LocalCartProduct {
  return {
    id: 'local_prod_1',
    cartId: 'local_cart_1',
    productId: null,
    name: 'Harina PAN',
    priceBs: 120.25,
    priceUsd: 2.05,
    quantity: 2,
    isManualEntry: true,
    imageUrl: null,
    supermarket: 'Mi Mercado',
    createdAt: '2026-12-13T10:01:00Z',
    updatedAt: '2026-12-13T10:01:00Z',
    ...overrides,
  };
}

describe('migrationService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.getState().reset();
    mockedNetworkState.mockResolvedValue({ isConnected: true, isInternetReachable: true });
    mockedGetDb.mockResolvedValue({
      runAsync: mockRunAsync,
      withTransactionAsync: mockWithTransactionAsync,
    });
    mockedQueue.hasPendingOp.mockResolvedValue(false);
    mockedQueue.getPendingCount.mockResolvedValue(0);
    mockedSyncAll.mockResolvedValue({ synced: 2, failed: 0, serverVersions: {} });
  });

  it('wraps ownership rewrites and deduplicated cents enqueue inside database.withTransactionAsync()', async () => {
    const events: string[] = [];

    mockWithTransactionAsync.mockImplementationOnce(async (fn: () => Promise<void>) => {
      events.push('tx:start');
      await fn();
      events.push('tx:end');
    });
    mockRunAsync.mockImplementation(async (sql: string) => {
      events.push(`sql:${sql}`);
      return { changes: 1, lastInsertRowId: 0 };
    });
    mockedQueue.rewriteUserId.mockImplementationOnce(async () => {
      events.push('queue:rewriteUserId');
    });

    const unsyncedCart = makeLocalCart({
      id: 'local_cart_1',
      supermarketId: 'local_sup_1',
      supermarketName: 'Bodega Sur',
      hasBudget: true,
      budgetBs: 1500.5,
      budgetUsd: 25.1,
      syncedAt: null,
    });
    const alreadyQueuedCart = makeLocalCart({
      id: 'local_cart_2',
      supermarketId: 'sup-server-1',
      supermarketName: 'Central',
      syncedAt: null,
    });
    const syncedCart = makeLocalCart({
      id: 'server-cart-uuid',
      syncedAt: '2026-12-13T09:00:00Z',
    });

    const productToEnqueue = makeLocalProduct({
      id: 'local_prod_1',
      cartId: 'local_cart_1',
      name: 'Café',
      priceBs: 185.75,
      priceUsd: 3.1,
      quantity: 3,
    });
    const productAlreadyQueued = makeLocalProduct({
      id: 'local_prod_2',
      cartId: 'local_cart_1',
      name: 'Azúcar',
    });

    // First getAll(oldUserId) inside transaction, second getAll(newUserId) during reconcileCartStore
    mockedCartRepo.getAll
      .mockResolvedValueOnce([unsyncedCart, alreadyQueuedCart, syncedCart])
      .mockResolvedValueOnce([{ ...unsyncedCart, userId: 'user-new' }]);

    mockedProductRepo.getByCartId.mockResolvedValue([productToEnqueue, productAlreadyQueued]);

    mockedQueue.hasPendingOp.mockImplementation(async (table, localId) => {
      if (table === SYNC_TABLES.CARTS && localId === 'local_cart_2') return true;
      if (table === SYNC_TABLES.CART_PRODUCTS && localId === 'local_prod_2') return true;
      return false;
    });

    const result = await migrationService.migrateGuestData('guest-1', 'user-new');

    expect(result).toEqual({ success: true });
    expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);

    // Ownership updates and syncQueue.rewriteUserId ran inside the transaction
    expect(events[0]).toBe('tx:start');
    expect(events).toContain('sql:UPDATE carts SET user_id = ? WHERE user_id = ?');
    expect(events).toContain('sql:UPDATE supermarkets SET user_id = ? WHERE user_id = ?');
    expect(events).toContain('queue:rewriteUserId');
    expect(events[events.length - 1]).toBe('tx:end');

    expect(mockRunAsync).toHaveBeenCalledWith('UPDATE carts SET user_id = ? WHERE user_id = ?', [
      'user-new',
      'guest-1',
    ]);
    expect(mockRunAsync).toHaveBeenCalledWith(
      'UPDATE supermarkets SET user_id = ? WHERE user_id = ?',
      ['user-new', 'guest-1']
    );
    expect(mockedQueue.rewriteUserId).toHaveBeenCalledWith('guest-1', 'user-new');

    // Deduplication: local_cart_2 and local_prod_2 were skipped; syncedCart was skipped
    expect(mockedQueue.enqueue).toHaveBeenCalledTimes(2);

    // Cart payload carries cents integers and newSupermarket for local_ supermarketId
    expect(mockedQueue.enqueue).toHaveBeenNthCalledWith(
      1,
      SYNC_TABLES.CARTS,
      SYNC_ACTIONS.INSERT,
      'local_cart_1',
      {
        id: 'local_cart_1',
        supermarketId: undefined,
        newSupermarket: { name: 'Bodega Sur' },
        hasBudget: true,
        budgetBs: 150050,
        budgetUsd: 2510,
        userId: 'user-new',
      }
    );

    // Product payload carries cents integers
    expect(mockedQueue.enqueue).toHaveBeenNthCalledWith(
      2,
      SYNC_TABLES.CART_PRODUCTS,
      SYNC_ACTIONS.INSERT,
      'local_prod_1',
      {
        id: 'local_prod_1',
        cartId: 'local_cart_1',
        supermarketId: 'local_sup_1',
        name: 'Café',
        priceUsd: 310,
        priceBs: 18575,
        quantity: 3,
        isManualEntry: true,
        imageUrl: null,
        userId: 'user-new',
      }
    );

    expect(mockedSyncAll).toHaveBeenCalledWith('user-new');
  });

  it('propagates { success: false } when online syncAll() reports failed > 0 and still reconciles cartStore', async () => {
    const migratedCart = makeLocalCart({ id: 'local_cart_fail', userId: 'user-new' });
    mockedCartRepo.getAll
      .mockResolvedValueOnce([makeLocalCart({ id: 'local_cart_fail', userId: 'guest-1' })])
      .mockResolvedValueOnce([migratedCart]);
    mockedProductRepo.getByCartId.mockResolvedValue([]);
    mockedSyncAll.mockResolvedValueOnce({ synced: 0, failed: 1, serverVersions: {} });
    mockedQueue.getPendingCount.mockResolvedValueOnce(1);

    const result = await migrationService.migrateGuestData('guest-1', 'user-new');

    expect(result.success).toBe(false);
    expect(result.error).toBe('No se pudieron sincronizar todos los datos migrados');
    expect(mockedSyncAll).toHaveBeenCalledWith('user-new');
    expect(useCartStore.getState().carts).toHaveLength(1);
    expect(useCartStore.getState().carts[0]?.id).toBe('local_cart_fail');
    expect(useCartStore.getState().pendingSyncCount).toBe(1);
  });

  it('returns { success: true } when offline once queued and reconciles useCartStore with integer-cents totals', async () => {
    mockedNetworkState.mockResolvedValueOnce({
      isConnected: false,
      isInternetReachable: false,
    });

    const migratedCart = makeLocalCart({
      id: 'local_cart_offline',
      userId: 'user-new',
      supermarketName: 'Excelsior',
      supermarketId: 'sup-uuid-1',
    });
    const product = makeLocalProduct({
      id: 'local_prod_offline',
      cartId: 'local_cart_offline',
      priceBs: 10.1,
      priceUsd: 0.2,
      quantity: 3,
    });

    mockedCartRepo.getAll
      .mockResolvedValueOnce([makeLocalCart({ id: 'local_cart_offline', userId: 'guest-1' })])
      .mockResolvedValueOnce([migratedCart]);
    mockedProductRepo.getByCartId.mockResolvedValue([product]);
    mockedQueue.getPendingCount.mockResolvedValueOnce(2);

    useCartStore.setState({ activeCartId: 'local_cart_offline' });

    const result = await migrationService.migrateGuestData('guest-1', 'user-new');

    expect(result).toEqual({ success: true });
    expect(mockedSyncAll).not.toHaveBeenCalled();

    const state = useCartStore.getState();
    expect(state.carts).toHaveLength(1);
    expect(state.carts[0]?.id).toBe('local_cart_offline');
    expect(state.carts[0]?.totalBs).toBe(30.3);
    expect(state.carts[0]?.totalUsd).toBe(0.6);
    expect(state.activeCartId).toBe('local_cart_offline');
    expect(state.pendingSyncCount).toBe(2);
  });
});
