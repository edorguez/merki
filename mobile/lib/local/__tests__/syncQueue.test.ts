import { syncQueue, type SyncQueueItem } from '../syncQueue';
import { getDb } from '../database';
import { SYNC_ACTIONS, SYNC_STATUS, SYNC_TABLES } from '../../../types/sync';

const mockRunAsync = jest.fn();
const mockGetFirstAsync = jest.fn();
const mockGetAllAsync = jest.fn();

jest.mock('../database', () => ({
  getDb: jest.fn(async () => ({
    runAsync: mockRunAsync,
    getFirstAsync: mockGetFirstAsync,
    getAllAsync: mockGetAllAsync,
  })),
}));

describe('syncQueue', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getDb as jest.Mock).mockResolvedValue({
      runAsync: mockRunAsync,
      getFirstAsync: mockGetFirstAsync,
      getAllAsync: mockGetAllAsync,
    });
  });

  describe('markFailed()', () => {
    it('uses atomic SQL retry_count = retry_count + 1 with dead-letter threshold transition', async () => {
      mockRunAsync.mockResolvedValueOnce({ changes: 1 });

      await syncQueue.markFailed(42, 'validation failed');

      expect(mockRunAsync).toHaveBeenCalledTimes(1);
      const [sql, params] = mockRunAsync.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('SET retry_count = retry_count + 1');
      expect(sql).toContain('CASE WHEN retry_count + 1 >= ? THEN ? ELSE ? END');
      expect(sql).toContain('WHERE id = ?');
      expect(params).toEqual([5, SYNC_STATUS.FAILED, SYNC_STATUS.PENDING, 'validation failed', 42]);
    });

    it('keeps row pending for retries 1..4 and transitions to failed dead-letter on retry 5', async () => {
      const row = {
        id: 7,
        retryCount: 0,
        status: SYNC_STATUS.SYNCING,
        error: null as string | null,
      };

      mockRunAsync.mockImplementation(async (_sql: string, params: unknown[]) => {
        const [maxRetries, failedStatus, pendingStatus, errMsg] = params as [
          number,
          string,
          string,
          string,
          number,
        ];
        row.retryCount += 1;
        row.status =
          row.retryCount >= maxRetries
            ? (failedStatus as typeof row.status)
            : (pendingStatus as typeof row.status);
        row.error = errMsg;
        return { changes: 1 };
      });

      for (let attempt = 1; attempt <= 4; attempt++) {
        await syncQueue.markFailed(7, `err-${attempt}`);
        expect(row.retryCount).toBe(attempt);
        expect(row.status).toBe(SYNC_STATUS.PENDING);
      }

      await syncQueue.markFailed(7, 'err-5');
      expect(row.retryCount).toBe(5);
      expect(row.status).toBe(SYNC_STATUS.FAILED);
      expect(row.error).toBe('err-5');
    });
  });

  describe('markPermanentlyFailed()', () => {
    it('immediately transitions row to failed status with error message', async () => {
      mockRunAsync.mockResolvedValueOnce({ changes: 1 });

      await syncQueue.markPermanentlyFailed(15, 'invalid_json');

      expect(mockRunAsync).toHaveBeenCalledWith(
        'UPDATE sync_queue SET status = ?, error = ? WHERE id = ?',
        [SYNC_STATUS.FAILED, 'invalid_json', 15]
      );
    });
  });

  describe('retryFailed()', () => {
    it('resets failed dead-letter rows back to pending with retry_count = 0 and error = NULL', async () => {
      mockRunAsync.mockResolvedValueOnce({ changes: 3 });

      await syncQueue.retryFailed();

      expect(mockRunAsync).toHaveBeenCalledWith(
        'UPDATE sync_queue SET status = ?, retry_count = 0, error = NULL WHERE status = ?',
        [SYNC_STATUS.PENDING, SYNC_STATUS.FAILED]
      );
    });
  });

  describe('hasPendingOp()', () => {
    it('queries both pending and syncing statuses and returns true when count > 0', async () => {
      mockGetFirstAsync.mockResolvedValueOnce({ count: 1 });

      const result = await syncQueue.hasPendingOp(SYNC_TABLES.CARTS, 'cart-123');

      expect(result).toBe(true);
      expect(mockGetFirstAsync).toHaveBeenCalledWith(
        'SELECT COUNT(*) as count FROM sync_queue WHERE table_name = ? AND local_id = ? AND status IN (?, ?)',
        [SYNC_TABLES.CARTS, 'cart-123', SYNC_STATUS.PENDING, SYNC_STATUS.SYNCING]
      );
    });

    it('returns false when count is 0 or row is null', async () => {
      mockGetFirstAsync.mockResolvedValueOnce({ count: 0 });
      expect(await syncQueue.hasPendingOp(SYNC_TABLES.CART_PRODUCTS, 'prod-1')).toBe(false);

      mockGetFirstAsync.mockResolvedValueOnce(null);
      expect(await syncQueue.hasPendingOp(SYNC_TABLES.CART_PRODUCTS, 'prod-2')).toBe(false);
    });
  });

  describe('getPendingLocalIds()', () => {
    it('executes a single SELECT DISTINCT query for pending and syncing local IDs', async () => {
      mockGetAllAsync.mockResolvedValueOnce([{ local_id: 'cart-1' }, { local_id: 'cart-2' }]);

      const ids = await syncQueue.getPendingLocalIds(SYNC_TABLES.CARTS);

      expect(ids).toEqual(new Set(['cart-1', 'cart-2']));
      expect(mockGetAllAsync).toHaveBeenCalledTimes(1);
      expect(mockGetAllAsync).toHaveBeenCalledWith(
        'SELECT DISTINCT local_id FROM sync_queue WHERE table_name = ? AND status IN (?, ?)',
        [SYNC_TABLES.CARTS, SYNC_STATUS.PENDING, SYNC_STATUS.SYNCING]
      );
    });
  });

  describe('rewriteUserId()', () => {
    it('tolerates malformed JSON rows while rewriting userId and user_id on valid rows', async () => {
      const rows: SyncQueueItem[] = [
        {
          id: 1,
          tableName: SYNC_TABLES.CARTS,
          action: SYNC_ACTIONS.INSERT,
          localId: 'local_bad',
          payload: '{not-valid-json',
          status: SYNC_STATUS.PENDING,
          error: null,
          createdAt: '2026-12-13T10:00:00Z',
          retryCount: 0,
        },
        {
          id: 2,
          tableName: SYNC_TABLES.CARTS,
          action: SYNC_ACTIONS.INSERT,
          localId: 'local_camel',
          payload: JSON.stringify({ id: 'local_camel', userId: 'guest-1' }),
          status: SYNC_STATUS.PENDING,
          error: null,
          createdAt: '2026-12-13T10:01:00Z',
          retryCount: 0,
        },
        {
          id: 3,
          tableName: SYNC_TABLES.CART_PRODUCTS,
          action: SYNC_ACTIONS.INSERT,
          localId: 'local_snake',
          payload: JSON.stringify({ id: 'local_snake', user_id: 'guest-1' }),
          status: SYNC_STATUS.PENDING,
          error: null,
          createdAt: '2026-12-13T10:02:00Z',
          retryCount: 0,
        },
        {
          id: 4,
          tableName: SYNC_TABLES.CARTS,
          action: SYNC_ACTIONS.UPDATE,
          localId: 'local_other',
          payload: JSON.stringify({ id: 'local_other', userId: 'someone-else' }),
          status: SYNC_STATUS.PENDING,
          error: null,
          createdAt: '2026-12-13T10:03:00Z',
          retryCount: 0,
        },
      ];

      mockGetAllAsync.mockResolvedValueOnce(rows);
      mockRunAsync.mockResolvedValue({ changes: 1 });

      await expect(syncQueue.rewriteUserId('guest-1', 'user-new')).resolves.toBeUndefined();

      expect(mockRunAsync).toHaveBeenCalledTimes(2);
      expect(mockRunAsync).toHaveBeenNthCalledWith(
        1,
        'UPDATE sync_queue SET payload = ? WHERE id = ?',
        [JSON.stringify({ id: 'local_camel', userId: 'user-new' }), 2]
      );
      expect(mockRunAsync).toHaveBeenNthCalledWith(
        2,
        'UPDATE sync_queue SET payload = ? WHERE id = ?',
        [JSON.stringify({ id: 'local_snake', user_id: 'user-new' }), 3]
      );
    });
  });
});
