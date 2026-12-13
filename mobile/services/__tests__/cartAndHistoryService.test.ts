import { createCart, getCartDetail } from '../cartService';
import { getCarts } from '../historyService';
import { apiGet } from '../api';
import {
  cartRepository,
  type LocalCart,
  type LocalCartProduct,
  type LocalCartWithProducts,
} from '../../lib/local/repositories/cartRepository';
import { cartProductRepository } from '../../lib/local/repositories/cartProductRepository';
import { syncQueue } from '../../lib/local/syncQueue';
import { syncService } from '../syncService';
import { useCartStore } from '../../store/cartStore';
import { SYNC_ACTIONS, SYNC_TABLES } from '../../types/sync';

jest.mock('../api', () => ({
  apiGet: jest.fn(),
}));

jest.mock('../../lib/local/repositories/cartRepository', () => ({
  cartRepository: {
    upsert: jest.fn(),
    getById: jest.fn(),
    getAll: jest.fn(),
    update: jest.fn(),
  },
}));

jest.mock('../../lib/local/repositories/cartProductRepository', () => ({
  cartProductRepository: {
    upsert: jest.fn(),
    getByCartId: jest.fn(),
    getCartTotals: jest.fn(),
  },
}));

const mockWithTransactionAsync = jest.fn(async (fn: () => Promise<void>) => fn());

jest.mock('../../lib/local/database', () => ({
  getDb: jest.fn(async () => ({
    withTransactionAsync: mockWithTransactionAsync,
  })),
}));

jest.mock('../../lib/local/syncQueue', () => ({
  syncQueue: {
    hasPendingOp: jest.fn(async () => false),
    getPendingLocalIds: jest.fn(async () => new Set<string>()),
  },
}));

jest.mock('../syncService', () => ({
  syncService: {
    enqueue: jest.fn(async () => undefined),
    flushInBackground: jest.fn(),
  },
}));

const mockedApiGet = apiGet as jest.Mock;
const mockedCartRepo = cartRepository as jest.Mocked<typeof cartRepository>;
const mockedProductRepo = cartProductRepository as jest.Mocked<typeof cartProductRepository>;
const mockedQueue = syncQueue as jest.Mocked<typeof syncQueue>;
const mockedEnqueue = syncService.enqueue as jest.Mock;
const mockedFlush = syncService.flushInBackground as jest.Mock;

function makeLocalCart(overrides: Partial<LocalCart> = {}): LocalCart {
  return {
    id: 'server-cart-1',
    supermarketId: 'sup-1',
    supermarketName: 'Excelsior',
    userId: 'user-1',
    isActive: true,
    hasBudget: true,
    budgetBs: 1000,
    budgetUsd: 20,
    totalEstimatedBs: 500,
    totalEstimatedUsd: 10,
    createdAt: '2026-12-13T10:00:00Z',
    updatedAt: '2026-12-13T10:10:00Z',
    syncedAt: '2026-12-13T10:00:00Z',
    deletedAt: null,
    ...overrides,
  };
}

function makeLocalProduct(overrides: Partial<LocalCartProduct> = {}): LocalCartProduct {
  return {
    id: 'prod-server-1',
    cartId: 'server-cart-1',
    productId: 'catalog-1',
    name: 'Arroz',
    priceBs: 100,
    priceUsd: 2,
    quantity: 1,
    isManualEntry: false,
    imageUrl: null,
    supermarket: 'Excelsior',
    createdAt: '2026-12-13T10:01:00Z',
    updatedAt: '2026-12-13T10:01:00Z',
    ...overrides,
  };
}

describe('cartService & historyService (Offline-first & Locked Business Rule #12)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCartStore.getState().reset();
    mockedQueue.hasPendingOp.mockResolvedValue(false);
    mockedQueue.getPendingLocalIds.mockResolvedValue(new Set<string>());
    mockWithTransactionAsync.mockImplementation(async (fn: () => Promise<void>) => fn());
    mockedProductRepo.getByCartId.mockResolvedValue([]);
  });

  describe('cartService.createCart()', () => {
    it('writes locally to SQLite, enqueues a SyncOperation in cents, and triggers flushInBackground without blocking on network', async () => {
      mockedCartRepo.upsert.mockResolvedValueOnce(
        makeLocalCart({
          id: 'local_cart_new',
          supermarketId: 'sup-uuid-1',
          supermarketName: 'Central',
          budgetBs: 2500.5,
          budgetUsd: 40.25,
          syncedAt: null,
        })
      );

      const created = await createCart(
        {
          supermarketId: 'sup-uuid-1',
          supermarketName: 'Central',
          hasBudget: true,
          budgetBs: 2500.5,
          budgetUsd: 40.25,
        },
        'user-1'
      );

      expect(created.id).toBe('local_cart_new');
      expect(created.supermarketId).toBe('sup-uuid-1');
      expect(created.budgetBs).toBe(2500.5);
      expect(created.budgetUsd).toBe(40.25);

      expect(mockedCartRepo.upsert).toHaveBeenCalledTimes(1);
      expect(mockedEnqueue).toHaveBeenCalledWith(
        SYNC_TABLES.CARTS,
        SYNC_ACTIONS.INSERT,
        'local_cart_new',
        expect.objectContaining({
          id: 'local_cart_new',
          supermarketId: 'sup-uuid-1',
          hasBudget: true,
          budgetBs: 250050,
          budgetUsd: 4025,
          userId: 'user-1',
        })
      );
      expect(mockedFlush).toHaveBeenCalledWith('user-1');
      expect(mockedApiGet).not.toHaveBeenCalled();
    });
  });

  describe('cartService.getCartDetail() — client-wins sync', () => {
    it('preserves local cart and skips cartRepository.upsert when cart has a pending op', async () => {
      const localCartWithProducts: LocalCartWithProducts = {
        ...makeLocalCart({
          id: 'server-cart-1',
          isActive: false,
          totalEstimatedBs: 750,
          totalEstimatedUsd: 15,
        }),
        products: [makeLocalProduct({ id: 'prod-server-1', quantity: 3 })],
      };

      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'server-cart-1',
          supermarketId: 'sup-1',
          supermarketName: 'Excelsior',
          userId: 'user-1',
          isActive: true,
          hasBudget: true,
          budgetBs: 100000,
          budgetUsd: 2000,
          totalEstimatedBs: 20000,
          totalEstimatedUsd: 400,
          createdAt: '2026-12-13T10:00:00Z',
          updatedAt: '2026-12-13T10:05:00Z',
          products: [
            {
              id: 'prod-server-1',
              cartId: 'server-cart-1',
              productId: 'catalog-1',
              name: 'Arroz',
              priceBs: 10000,
              priceUsd: 200,
              imageUrl: null,
              quantity: 1,
              isManualEntry: false,
              createdAt: '2026-12-13T10:01:00Z',
              updatedAt: '2026-12-13T10:01:00Z',
            },
          ],
        },
      });

      mockedQueue.hasPendingOp.mockImplementation(async (table, localId) => {
        return table === SYNC_TABLES.CARTS && localId === 'server-cart-1';
      });
      mockedCartRepo.getById.mockResolvedValueOnce(localCartWithProducts);

      const detail = await getCartDetail('server-cart-1', 'user-1');

      expect(mockedCartRepo.upsert).not.toHaveBeenCalled();
      expect(detail.isActive).toBe(false);
      expect(detail.totalEstimatedBs).toBe(750);
      expect(detail.totalEstimatedUsd).toBe(15);
    });

    it('skips overwriting a server product with a pending local edit and preserves local cart totals', async () => {
      const localEditedProduct = makeLocalProduct({
        id: 'prod-server-1',
        name: 'Arroz Editado Local',
        priceBs: 150,
        priceUsd: 3,
        quantity: 4,
      });
      const localCartWithProducts: LocalCartWithProducts = {
        ...makeLocalCart({
          id: 'server-cart-1',
          totalEstimatedBs: 600,
          totalEstimatedUsd: 12,
        }),
        products: [localEditedProduct],
      };

      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'server-cart-1',
          supermarketId: 'sup-1',
          supermarketName: 'Excelsior',
          userId: 'user-1',
          isActive: true,
          hasBudget: true,
          budgetBs: 100000,
          budgetUsd: 2000,
          totalEstimatedBs: 10000,
          totalEstimatedUsd: 200,
          createdAt: '2026-12-13T10:00:00Z',
          updatedAt: '2026-12-13T10:05:00Z',
          products: [
            {
              id: 'prod-server-1',
              cartId: 'server-cart-1',
              productId: 'catalog-1',
              name: 'Arroz Viejo Servidor',
              priceBs: 10000,
              priceUsd: 200,
              imageUrl: null,
              quantity: 1,
              isManualEntry: false,
              createdAt: '2026-12-13T10:01:00Z',
              updatedAt: '2026-12-13T10:01:00Z',
            },
          ],
        },
      });

      mockedProductRepo.getByCartId.mockResolvedValueOnce([localEditedProduct]);
      mockedQueue.hasPendingOp.mockImplementation(async (table, localId) => {
        return table === SYNC_TABLES.CART_PRODUCTS && localId === 'prod-server-1';
      });
      mockedCartRepo.getById.mockResolvedValue(localCartWithProducts);

      const detail = await getCartDetail('server-cart-1', 'user-1');

      expect(mockedProductRepo.upsert).not.toHaveBeenCalled();
      expect(mockedCartRepo.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'server-cart-1',
          totalEstimatedBs: 600,
          totalEstimatedUsd: 12,
        })
      );
      expect(detail.totalEstimatedBs).toBe(600);
      expect(detail.totalEstimatedUsd).toBe(12);
      expect(detail.products).toHaveLength(1);
      expect(detail.products[0]?.name).toBe('Arroz Editado Local');
      expect(detail.products[0]?.quantity).toBe(4);
    });

    it('preserves local totals and returns newly-added offline local_* product not yet on server', async () => {
      const serverProduct = makeLocalProduct({
        id: 'prod-server-1',
        name: 'Arroz',
        priceBs: 100,
        priceUsd: 2,
        quantity: 1,
      });
      const pendingOfflineProduct = makeLocalProduct({
        id: 'local_prod_offline_1',
        productId: null,
        name: 'Queso Paisa',
        priceBs: 250,
        priceUsd: 5,
        quantity: 2,
        isManualEntry: true,
      });
      const localCartWithProducts: LocalCartWithProducts = {
        ...makeLocalCart({
          id: 'server-cart-1',
          totalEstimatedBs: 600,
          totalEstimatedUsd: 12,
        }),
        products: [serverProduct, pendingOfflineProduct],
      };

      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'server-cart-1',
          supermarketId: 'sup-1',
          supermarketName: 'Excelsior',
          userId: 'user-1',
          isActive: true,
          hasBudget: true,
          budgetBs: 100000,
          budgetUsd: 2000,
          totalEstimatedBs: 10000,
          totalEstimatedUsd: 200,
          createdAt: '2026-12-13T10:00:00Z',
          updatedAt: '2026-12-13T10:05:00Z',
          products: [
            {
              id: 'prod-server-1',
              cartId: 'server-cart-1',
              productId: 'catalog-1',
              name: 'Arroz',
              priceBs: 10000,
              priceUsd: 200,
              imageUrl: null,
              quantity: 1,
              isManualEntry: false,
              createdAt: '2026-12-13T10:01:00Z',
              updatedAt: '2026-12-13T10:01:00Z',
            },
          ],
        },
      });

      mockedProductRepo.getByCartId.mockResolvedValueOnce([serverProduct, pendingOfflineProduct]);
      mockedQueue.hasPendingOp.mockImplementation(async (table, localId) => {
        return table === SYNC_TABLES.CART_PRODUCTS && localId === 'local_prod_offline_1';
      });
      mockedCartRepo.getById.mockResolvedValue(localCartWithProducts);

      const detail = await getCartDetail('server-cart-1', 'user-1');

      // Cart metadata upsert keeps local totals (600 Bs / 12 USD), NOT stale server totals (100 Bs / 2 USD)
      expect(mockedCartRepo.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'server-cart-1',
          totalEstimatedBs: 600,
          totalEstimatedUsd: 12,
        })
      );
      expect(detail.totalEstimatedBs).toBe(600);
      expect(detail.totalEstimatedUsd).toBe(12);
      expect(detail.products.map(p => p.id)).toEqual(['prod-server-1', 'local_prod_offline_1']);
      expect(detail.products[1]?.name).toBe('Queso Paisa');
    });
  });

  describe('historyService.getCarts() — client-wins & offline flag', () => {
    it('batches pending ID lookup via getPendingLocalIds(), wraps cache writes in a transaction, and preserves pending local carts', async () => {
      const localPendingCart = makeLocalCart({
        id: 'cart-pending',
        isActive: false,
        supermarketName: 'Bodega Local',
        totalEstimatedBs: 900,
        totalEstimatedUsd: 18,
        createdAt: '2026-12-13T12:00:00Z',
      });
      const localSyncedCart = makeLocalCart({
        id: 'cart-clean',
        isActive: false,
        supermarketName: 'Central',
        totalEstimatedBs: 400,
        totalEstimatedUsd: 8,
        createdAt: '2026-12-13T11:00:00Z',
      });

      mockedApiGet.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'cart-pending',
            supermarketId: 'sup-1',
            supermarketName: 'Bodega Server Stale',
            userId: 'user-1',
            isActive: true,
            hasBudget: true,
            budgetBs: 100000,
            budgetUsd: 2000,
            totalEstimatedBs: 10000,
            totalEstimatedUsd: 200,
            createdAt: '2026-12-13T12:00:00Z',
            updatedAt: '2026-12-13T12:05:00Z',
          },
          {
            id: 'cart-clean',
            supermarketId: 'sup-2',
            supermarketName: 'Central',
            userId: 'user-1',
            isActive: false,
            hasBudget: false,
            budgetBs: null,
            budgetUsd: null,
            totalEstimatedBs: 40000,
            totalEstimatedUsd: 800,
            createdAt: '2026-12-13T11:00:00Z',
            updatedAt: '2026-12-13T11:05:00Z',
          },
        ],
      });

      mockedQueue.getPendingLocalIds.mockResolvedValueOnce(new Set(['cart-pending']));
      mockedCartRepo.getAll.mockResolvedValueOnce([localPendingCart, localSyncedCart]);

      const result = await getCarts('user-1');

      expect(result.isOffline).toBe(false);
      // Single batched query for pending local IDs, and cache writes wrapped in a transaction
      expect(mockedQueue.getPendingLocalIds).toHaveBeenCalledTimes(1);
      expect(mockedQueue.getPendingLocalIds).toHaveBeenCalledWith(SYNC_TABLES.CARTS);
      expect(mockedQueue.hasPendingOp).not.toHaveBeenCalled();
      expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
      // Only cart-clean was upserted from server; cart-pending was protected
      expect(mockedCartRepo.upsert).toHaveBeenCalledTimes(1);
      expect(mockedCartRepo.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'cart-clean' })
      );

      expect(result.carts).toHaveLength(2);
      expect(result.carts[0]?.id).toBe('cart-pending');
      expect(result.carts[0]?.isActive).toBe(false);
      expect(result.carts[0]?.supermarketName).toBe('Bodega Local');
      expect(result.carts[0]?.totalEstimatedBs).toBe(900);
      expect(result.carts[1]?.id).toBe('cart-clean');
      expect(result.carts[1]?.totalEstimatedBs).toBe(400);
    });

    it('returns { carts, isOffline: true } with local SQLite carts when offline', async () => {
      mockedApiGet.mockRejectedValueOnce(new TypeError('Network request failed'));
      mockedCartRepo.getAll.mockResolvedValueOnce([
        makeLocalCart({
          id: 'local_cart_1',
          supermarketName: 'Mercado Offline',
          totalEstimatedBs: 350,
          totalEstimatedUsd: 7,
          createdAt: '2026-12-13T14:00:00Z',
        }),
      ]);

      const result = await getCarts('user-1');

      expect(result.isOffline).toBe(true);
      expect(result.carts).toHaveLength(1);
      expect(result.carts[0]?.id).toBe('local_cart_1');
      expect(result.carts[0]?.supermarketName).toBe('Mercado Offline');
      expect(result.carts[0]?.totalEstimatedBs).toBe(350);
    });
  });
});
