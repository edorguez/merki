import * as SecureStore from 'expo-secure-store';
import { clearAllLocalData, resetLocalDatabase } from '../cleanup';
import { closeDb, getDb } from '../database';
import { syncService } from '../../../services/syncService';
import { safeClear } from '../../../utils/storage';

const mockExecAsync = jest.fn<Promise<void>, [string]>(async () => undefined);

jest.mock('../database', () => ({
  getDb: jest.fn(async () => ({
    execAsync: mockExecAsync,
  })),
  closeDb: jest.fn(async () => undefined),
}));

jest.mock('../../../services/syncService', () => ({
  syncService: {
    cancelAndWaitForSync: jest.fn(async () => undefined),
  },
}));

jest.mock('../../../utils/storage', () => ({
  safeClear: jest.fn(async () => undefined),
}));

const mockedGetDb = getDb as jest.Mock;
const mockedCloseDb = closeDb as jest.Mock;
const mockedCancelAndWait = syncService.cancelAndWaitForSync as jest.Mock;
const mockedSafeClear = safeClear as jest.Mock;
const mockedDeleteSecureItem = SecureStore.deleteItemAsync as jest.Mock;

describe('local cleanup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetDb.mockResolvedValue({ execAsync: mockExecAsync });
    mockedCloseDb.mockResolvedValue(undefined);
    mockedCancelAndWait.mockResolvedValue(undefined);
    mockedSafeClear.mockResolvedValue(undefined);
  });

  it('resetLocalDatabase() awaits syncService.cancelAndWaitForSync() BEFORE deleting SQLite tables and calling closeDb()', async () => {
    const order: string[] = [];
    let resolveCancel!: () => void;
    const cancelGate = new Promise<void>(resolve => {
      resolveCancel = resolve;
    });

    mockedCancelAndWait.mockImplementationOnce(async () => {
      order.push('cancelAndWaitForSync:start');
      await cancelGate;
      order.push('cancelAndWaitForSync:done');
    });
    mockExecAsync.mockImplementationOnce(async (sql: string) => {
      order.push('db.execAsync');
      expect(sql).toContain('DELETE FROM sync_queue');
      expect(sql).toContain('DELETE FROM cart_products');
      expect(sql).toContain('DELETE FROM carts');
      expect(sql).toContain('DELETE FROM supermarkets');
      expect(sql).toContain('DELETE FROM auth_cache');
    });
    mockedCloseDb.mockImplementationOnce(async () => {
      order.push('closeDb');
    });

    const resetPromise = resetLocalDatabase();

    // Yield microtasks: db.execAsync and closeDb MUST NOT run while cancelAndWaitForSync is pending
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['cancelAndWaitForSync:start']);
    expect(mockExecAsync).not.toHaveBeenCalled();
    expect(mockedCloseDb).not.toHaveBeenCalled();

    resolveCancel();
    await resetPromise;

    expect(order).toEqual([
      'cancelAndWaitForSync:start',
      'cancelAndWaitForSync:done',
      'db.execAsync',
      'closeDb',
    ]);
  });

  it('clearAllLocalData() cancels sync before wiping SQLite, closing DB, clearing AsyncStorage, and removing SecureStore keys', async () => {
    const order: string[] = [];

    mockedCancelAndWait.mockImplementationOnce(async () => {
      order.push('cancelAndWaitForSync');
    });
    mockExecAsync.mockImplementationOnce(async () => {
      order.push('db.execAsync');
    });
    mockedCloseDb.mockImplementationOnce(async () => {
      order.push('closeDb');
    });
    mockedSafeClear.mockImplementationOnce(async () => {
      order.push('safeClear');
    });
    mockedDeleteSecureItem.mockImplementation(async (key: string) => {
      order.push(`secureStore:${key}`);
    });

    await clearAllLocalData();

    expect(order).toEqual([
      'cancelAndWaitForSync',
      'db.execAsync',
      'closeDb',
      'safeClear',
      'secureStore:better-auth_cookie',
      'secureStore:better-auth_session_data',
      'secureStore:merki.prev.identity',
    ]);
  });
});
