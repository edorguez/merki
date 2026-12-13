import * as SQLite from 'expo-sqlite';
import { getDb, reconnectDb, closeDb } from '../database';

type MockDbHandle = SQLite.SQLiteDatabase & {
  execAsync: jest.Mock;
  runAsync: jest.Mock;
  getFirstAsync: jest.Mock;
  getAllAsync: jest.Mock;
  withTransactionAsync: jest.Mock;
  closeAsync: jest.Mock;
};

function createMockDb(userVersion = 1): MockDbHandle {
  return {
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async () => ({ changes: 0, lastInsertRowId: 0 })),
    getFirstAsync: jest.fn(async (sql: string) => {
      if (sql === 'PRAGMA user_version') {
        return { user_version: userVersion };
      }
      return null;
    }),
    getAllAsync: jest.fn(async () => []),
    withTransactionAsync: jest.fn(async (fn: () => Promise<void>) => fn()),
    closeAsync: jest.fn(async () => undefined),
  } as unknown as MockDbHandle;
}

const mockedOpenDatabaseAsync = SQLite.openDatabaseAsync as jest.Mock;

describe('database', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await closeDb();
  });

  afterEach(async () => {
    await closeDb();
  });

  it('returns cached handle on repeated getDb() calls without running SELECT 1', async () => {
    const mockDb = createMockDb(1);
    mockedOpenDatabaseAsync.mockResolvedValueOnce(mockDb);

    const first = await getDb();
    const second = await getDb();
    const third = await getDb();

    expect(first).toBe(mockDb);
    expect(second).toBe(mockDb);
    expect(third).toBe(mockDb);
    expect(mockedOpenDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(mockDb.getFirstAsync).toHaveBeenCalledTimes(1);
    expect(mockDb.getFirstAsync).toHaveBeenCalledWith('PRAGMA user_version');
    expect(mockDb.getFirstAsync).not.toHaveBeenCalledWith('SELECT 1');
  });

  it('reconnectDb(failedDb) only resets when failedDb === currentDb and never clobbers a newer handle or active openAndMigrate', async () => {
    const db1 = createMockDb(1);
    const db2 = createMockDb(1);

    mockedOpenDatabaseAsync.mockResolvedValueOnce(db1);
    const initial = await getDb();
    expect(initial).toBe(db1);

    // Hold openDatabaseAsync for db2 so we can test a concurrent caller with stale db1
    let resolveDb2!: (handle: MockDbHandle) => void;
    const db2Promise = new Promise<MockDbHandle>(resolve => {
      resolveDb2 = resolve;
    });
    mockedOpenDatabaseAsync.mockReturnValueOnce(db2Promise);

    // Caller A starts reconnecting after db1 failed
    const reconnectA = reconnectDb(db1);
    // Wait a tick for db1.closeAsync() and openDatabaseAsync() to start
    await Promise.resolve();

    // Caller B also saw db1 fail while db2's openAndMigrate is in flight
    const reconnectB = reconnectDb(db1);

    resolveDb2(db2);
    const [resultA, resultB] = await Promise.all([reconnectA, reconnectB]);

    expect(resultA).toBe(db2);
    expect(resultB).toBe(db2);
    expect(db1.closeAsync).toHaveBeenCalledTimes(1);
    expect(db2.closeAsync).not.toHaveBeenCalled();
    expect(mockedOpenDatabaseAsync).toHaveBeenCalledTimes(2);

    // Subsequent stale reconnectDb(db1) call does NOT clobber db2
    const resultC = await reconnectDb(db1);
    expect(resultC).toBe(db2);
    expect(db2.closeAsync).not.toHaveBeenCalled();
    expect(mockedOpenDatabaseAsync).toHaveBeenCalledTimes(2);
  });

  it('runs pending migrations atomically inside withTransactionAsync()', async () => {
    const events: string[] = [];
    const mockDb = createMockDb(0);
    mockDb.withTransactionAsync.mockImplementation(async (fn: () => Promise<void>) => {
      events.push('tx:start');
      await fn();
      events.push('tx:end');
    });
    mockDb.execAsync.mockImplementation(async (sql: string) => {
      events.push(sql.startsWith('PRAGMA') ? 'pragma' : 'ddl');
    });

    mockedOpenDatabaseAsync.mockResolvedValueOnce(mockDb);

    await getDb();

    expect(mockDb.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(events[0]).toBe('tx:start');
    expect(events[events.length - 1]).toBe('tx:end');
    expect(events[events.length - 2]).toBe('pragma');
    expect(mockDb.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 1;');
  });
});
