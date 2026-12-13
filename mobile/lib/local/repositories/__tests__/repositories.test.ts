import { supermarketRepository, type LocalSupermarket } from '../supermarketRepository';
import { cartRepository, type LocalCart } from '../cartRepository';
import { getDb, generateLocalId } from '../../database';

const mockRunAsync = jest.fn();
const mockGetFirstAsync = jest.fn();
const mockGetAllAsync = jest.fn();
const mockWithTransactionAsync = jest.fn();

jest.mock('../../database', () => ({
  getDb: jest.fn(),
  generateLocalId: jest.fn(() => 'local_generated_1'),
}));

const mockedGetDb = getDb as jest.Mock;
const mockedGenerateLocalId = generateLocalId as jest.Mock;

describe('Local SQLite repositories', () => {
  let inTransaction = false;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRunAsync.mockReset();
    mockGetFirstAsync.mockReset();
    mockGetAllAsync.mockReset();
    mockWithTransactionAsync.mockReset();
    inTransaction = false;

    mockWithTransactionAsync.mockImplementation(async (task: () => Promise<void>) => {
      inTransaction = true;
      try {
        await task();
      } finally {
        inTransaction = false;
      }
    });

    mockedGetDb.mockResolvedValue({
      runAsync: mockRunAsync,
      getFirstAsync: mockGetFirstAsync,
      getAllAsync: mockGetAllAsync,
      withTransactionAsync: mockWithTransactionAsync,
    });
    mockedGenerateLocalId.mockReturnValue('local_generated_1');
  });

  describe('supermarketRepository', () => {
    describe('getAll()', () => {
      it('queries user_id IS NULL OR user_id = ? when userId is provided and coerces isCustom', async () => {
        const rows = [
          {
            id: 'sup-global',
            name: 'Excelsior Gama',
            isCustom: 0,
            imageUrl: null,
            userId: null,
            createdAt: '2026-12-13T10:00:00Z',
            updatedAt: '2026-12-13T10:00:00Z',
          },
          {
            id: 'sup-custom',
            name: 'Mi Bodega',
            isCustom: 1,
            imageUrl: null,
            userId: 'user-1',
            createdAt: '2026-12-13T10:00:00Z',
            updatedAt: '2026-12-13T10:00:00Z',
          },
        ] as unknown as LocalSupermarket[];
        mockGetAllAsync.mockResolvedValueOnce(rows);

        const result = await supermarketRepository.getAll('user-1');

        expect(mockGetAllAsync).toHaveBeenCalledTimes(1);
        const [sql, params] = mockGetAllAsync.mock.calls[0] as [string, unknown[]];
        expect(sql).toContain('WHERE deleted_at IS NULL AND (user_id IS NULL OR user_id = ?)');
        expect(params).toEqual(['user-1']);
        expect(result).toHaveLength(2);
        expect(result[0]?.isCustom).toBe(false);
        expect(result[1]?.isCustom).toBe(true);
      });

      it('queries only user_id IS NULL when userId is omitted', async () => {
        mockGetAllAsync.mockResolvedValueOnce([]);

        await supermarketRepository.getAll();

        expect(mockGetAllAsync).toHaveBeenCalledTimes(1);
        const [sql, params] = mockGetAllAsync.mock.calls[0] as [string, unknown[]];
        expect(sql).toContain('WHERE deleted_at IS NULL AND user_id IS NULL');
        expect(sql).not.toContain('OR user_id = ?');
        expect(params).toEqual([]);
      });
    });

    describe('replaceId()', () => {
      it('is a no-op when oldId === newId', async () => {
        await supermarketRepository.replaceId('sup-1', 'sup-1');

        expect(mockWithTransactionAsync).not.toHaveBeenCalled();
        expect(mockRunAsync).not.toHaveBeenCalled();
      });

      it('runs inside withTransactionAsync, repoints carts, and renames supermarket when newId does not exist', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });
        mockGetFirstAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return null;
        });

        await supermarketRepository.replaceId('local_sup_1', 'server-sup-1');

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE carts SET supermarket_id = ? WHERE supermarket_id = ?',
          ['server-sup-1', 'local_sup_1']
        );
        expect(mockGetFirstAsync).toHaveBeenCalledWith('SELECT id FROM supermarkets WHERE id = ?', [
          'server-sup-1',
        ]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE supermarkets SET id = ?, updated_at = ? WHERE id = ?',
          ['server-sup-1', expect.any(String), 'local_sup_1']
        );
      });

      it('runs inside withTransactionAsync, repoints carts, and deletes oldId when newId already exists', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });
        mockGetFirstAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { id: 'server-sup-1' };
        });

        await supermarketRepository.replaceId('local_sup_1', 'server-sup-1');

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE carts SET supermarket_id = ? WHERE supermarket_id = ?',
          ['server-sup-1', 'local_sup_1']
        );
        expect(mockGetFirstAsync).toHaveBeenCalledWith('SELECT id FROM supermarkets WHERE id = ?', [
          'server-sup-1',
        ]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(2, 'DELETE FROM supermarkets WHERE id = ?', [
          'local_sup_1',
        ]);
      });
    });
  });

  describe('cartRepository', () => {
    const sampleCartRow: LocalCart = {
      id: 'cart-1',
      supermarketId: 'sup-1',
      supermarketName: 'Central Madeirense',
      userId: 'user-1',
      isActive: true,
      hasBudget: true,
      budgetBs: 5000,
      budgetUsd: 100,
      totalEstimatedBs: 1250.5,
      totalEstimatedUsd: 25.01,
      createdAt: '2026-12-10T09:00:00Z',
      updatedAt: '2026-12-13T11:30:00Z',
      deletedAt: null,
      syncedAt: null,
    };

    describe('upsert()', () => {
      it('inserts new cart persisting totalEstimatedBs, totalEstimatedUsd, createdAt, and updatedAt', async () => {
        // 1st getFirstAsync: check existing -> null
        // 2nd getFirstAsync: getById -> sampleCartRow
        mockGetFirstAsync.mockResolvedValueOnce(null).mockResolvedValueOnce(sampleCartRow);
        mockGetAllAsync.mockResolvedValueOnce([]);
        mockRunAsync.mockResolvedValueOnce({ changes: 1 });

        const saved = await cartRepository.upsert({
          id: 'cart-1',
          supermarketId: 'sup-1',
          supermarketName: 'Central Madeirense',
          userId: 'user-1',
          isActive: true,
          hasBudget: true,
          budgetBs: 5000,
          budgetUsd: 100,
          totalEstimatedBs: 1250.5,
          totalEstimatedUsd: 25.01,
          createdAt: '2026-12-10T09:00:00Z',
          updatedAt: '2026-12-13T11:30:00Z',
        });

        expect(mockRunAsync).toHaveBeenCalledTimes(1);
        const [sql, params] = mockRunAsync.mock.calls[0] as [string, unknown[]];
        expect(sql).toContain('INSERT INTO carts');
        expect(sql).toContain('total_estimated_bs, total_estimated_usd, created_at, updated_at');
        expect(params).toEqual([
          'cart-1',
          'sup-1',
          'Central Madeirense',
          'user-1',
          1,
          1,
          5000,
          100,
          1250.5,
          25.01,
          '2026-12-10T09:00:00Z',
          '2026-12-13T11:30:00Z',
        ]);
        expect(saved.totalEstimatedBs).toBe(1250.5);
        expect(saved.totalEstimatedUsd).toBe(25.01);
        expect(saved.createdAt).toBe('2026-12-10T09:00:00Z');
        expect(saved.updatedAt).toBe('2026-12-13T11:30:00Z');
      });

      it('updates existing cart persisting totalEstimatedBs, totalEstimatedUsd, and updatedAt', async () => {
        const updatedRow: LocalCart = {
          ...sampleCartRow,
          totalEstimatedBs: 2500,
          totalEstimatedUsd: 50,
          updatedAt: '2026-12-13T15:00:00Z',
        };
        mockGetFirstAsync.mockResolvedValueOnce(sampleCartRow).mockResolvedValueOnce(updatedRow);
        mockGetAllAsync.mockResolvedValueOnce([]);
        mockRunAsync.mockResolvedValueOnce({ changes: 1 });

        const saved = await cartRepository.upsert({
          id: 'cart-1',
          supermarketId: 'sup-1',
          supermarketName: 'Central Madeirense',
          isActive: false,
          hasBudget: true,
          budgetBs: 5000,
          budgetUsd: 100,
          totalEstimatedBs: 2500,
          totalEstimatedUsd: 50,
          updatedAt: '2026-12-13T15:00:00Z',
        });

        expect(mockRunAsync).toHaveBeenCalledTimes(1);
        const [sql, params] = mockRunAsync.mock.calls[0] as [string, unknown[]];
        expect(sql).toContain('UPDATE carts SET');
        expect(sql).toContain('total_estimated_bs = ?, total_estimated_usd = ?');
        expect(params).toEqual([
          'sup-1',
          'Central Madeirense',
          0,
          1,
          5000,
          100,
          2500,
          50,
          '2026-12-13T15:00:00Z',
          'cart-1',
        ]);
        expect(saved.totalEstimatedBs).toBe(2500);
        expect(saved.totalEstimatedUsd).toBe(50);
        expect(saved.updatedAt).toBe('2026-12-13T15:00:00Z');
      });

      it('preserves existing totalEstimatedBs and totalEstimatedUsd on update when omitted', async () => {
        mockGetFirstAsync.mockResolvedValueOnce(sampleCartRow).mockResolvedValueOnce(sampleCartRow);
        mockGetAllAsync.mockResolvedValueOnce([]);
        mockRunAsync.mockResolvedValueOnce({ changes: 1 });

        await cartRepository.upsert({
          id: 'cart-1',
          supermarketId: 'sup-1',
          supermarketName: 'Central Madeirense',
          budgetBs: 5000,
          budgetUsd: 100,
        });

        const [, params] = mockRunAsync.mock.calls[0] as [string, unknown[]];
        expect(params[6]).toBe(1250.5);
        expect(params[7]).toBe(25.01);
      });
    });

    describe('markSynced()', () => {
      it('executes inside withTransactionAsync, updates cart_products + carts with supermarketId, and populates synced_at', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });

        await cartRepository.markSynced('local_cart_1', 'server-cart-1', {
          supermarketId: 'server-sup-1',
        });

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE cart_products SET cart_id = ? WHERE cart_id = ?',
          ['server-cart-1', 'local_cart_1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE carts SET id = ?, supermarket_id = ?, synced_at = ?, updated_at = ? WHERE id = ?',
          ['server-cart-1', 'server-sup-1', expect.any(String), expect.any(String), 'local_cart_1']
        );
      });

      it('updates synced_at without touching cart_products when localId === serverId and no supermarketId', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });

        await cartRepository.markSynced('server-cart-1', 'server-cart-1');

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true]);
        expect(mockRunAsync).toHaveBeenCalledTimes(1);
        expect(mockRunAsync).toHaveBeenCalledWith(
          'UPDATE carts SET id = ?, synced_at = ?, updated_at = ? WHERE id = ?',
          ['server-cart-1', expect.any(String), expect.any(String), 'server-cart-1']
        );
      });

      it('merges cleanly (repoints cart_products, updates synced_at, deletes localId) when serverId already exists', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });
        mockGetFirstAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { id: 'server-cart-1' };
        });

        await cartRepository.markSynced('local_cart_1', 'server-cart-1', {
          supermarketId: 'server-sup-1',
        });

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true, true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE cart_products SET cart_id = ? WHERE cart_id = ?',
          ['server-cart-1', 'local_cart_1']
        );
        expect(mockGetFirstAsync).toHaveBeenCalledWith('SELECT id FROM carts WHERE id = ?', [
          'server-cart-1',
        ]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE carts SET supermarket_id = ?, synced_at = ?, updated_at = ? WHERE id = ?',
          ['server-sup-1', expect.any(String), expect.any(String), 'server-cart-1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(3, 'DELETE FROM carts WHERE id = ?', [
          'local_cart_1',
        ]);
      });

      it('merges cleanly without supermarketId when serverId already exists', async () => {
        mockRunAsync.mockResolvedValue({ changes: 1 });
        mockGetFirstAsync.mockResolvedValueOnce({ id: 'server-cart-1' });

        await cartRepository.markSynced('local_cart_1', 'server-cart-1');

        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE cart_products SET cart_id = ? WHERE cart_id = ?',
          ['server-cart-1', 'local_cart_1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE carts SET synced_at = ?, updated_at = ? WHERE id = ?',
          [expect.any(String), expect.any(String), 'server-cart-1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(3, 'DELETE FROM carts WHERE id = ?', [
          'local_cart_1',
        ]);
      });
    });

    describe('replaceId()', () => {
      it('is a no-op when oldId === newId', async () => {
        await cartRepository.replaceId('cart-1', 'cart-1');

        expect(mockWithTransactionAsync).not.toHaveBeenCalled();
        expect(mockRunAsync).not.toHaveBeenCalled();
      });

      it('executes inside withTransactionAsync, updating cart_products and carts atomically', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });

        await cartRepository.replaceId('local_cart_1', 'server-cart-1');

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE cart_products SET cart_id = ? WHERE cart_id = ?',
          ['server-cart-1', 'local_cart_1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE carts SET id = ?, updated_at = ? WHERE id = ?',
          ['server-cart-1', expect.any(String), 'local_cart_1']
        );
      });

      it('repoints cart_products, updates updated_at on newId, and deletes oldId when newId already exists', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });
        mockGetFirstAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { id: 'server-cart-1' };
        });

        await cartRepository.replaceId('local_cart_1', 'server-cart-1');

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true, true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE cart_products SET cart_id = ? WHERE cart_id = ?',
          ['server-cart-1', 'local_cart_1']
        );
        expect(mockGetFirstAsync).toHaveBeenCalledWith('SELECT id FROM carts WHERE id = ?', [
          'server-cart-1',
        ]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE carts SET updated_at = ? WHERE id = ?',
          [expect.any(String), 'server-cart-1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(3, 'DELETE FROM carts WHERE id = ?', [
          'local_cart_1',
        ]);
      });
    });

    describe('delete()', () => {
      it('executes inside withTransactionAsync, soft-deleting carts and cart_products atomically', async () => {
        const txFlags: boolean[] = [];
        mockRunAsync.mockImplementation(async () => {
          txFlags.push(inTransaction);
          return { changes: 1 };
        });

        await cartRepository.delete('cart-1');

        expect(mockWithTransactionAsync).toHaveBeenCalledTimes(1);
        expect(txFlags).toEqual([true, true]);
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          1,
          'UPDATE carts SET deleted_at = ?, updated_at = ? WHERE id = ?',
          [expect.any(String), expect.any(String), 'cart-1']
        );
        expect(mockRunAsync).toHaveBeenNthCalledWith(
          2,
          'UPDATE cart_products SET deleted_at = ? WHERE cart_id = ?',
          [expect.any(String), 'cart-1']
        );
      });
    });
  });
});
