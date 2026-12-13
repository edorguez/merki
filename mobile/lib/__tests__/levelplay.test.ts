import { LevelPlay } from 'unity-levelplay-mediation';
import {
  __resetForTests,
  areAdsReady,
  ensureAdsInitialized,
  subscribeAdsReady,
} from '../levelplay';

const mockedInit = LevelPlay.init as jest.Mock;

describe('levelplay watchdog and retry', () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    __resetForTests();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    __resetForTests();
    warnSpy.mockRestore();
    jest.useRealTimers();
  });

  it('triggers 10s watchdog when init callback never fires, resets initPromise, and allows subsequent retry to succeed', async () => {
    // First attempt: LevelPlay.init resolves its promise but never invokes callbacks
    mockedInit.mockImplementationOnce(async () => undefined);

    const listener = jest.fn();
    const unsubscribe = subscribeAdsReady(listener);

    const firstAttempt = ensureAdsInitialized('test-app-key');

    // Advance 10s to trip the watchdog
    await jest.advanceTimersByTimeAsync(10_000);

    await expect(firstAttempt).resolves.toBe(false);
    expect(areAdsReady()).toBe(false);
    expect(listener).toHaveBeenCalled();

    // Second attempt: LevelPlay.init invokes onInitSuccess
    mockedInit.mockImplementationOnce(
      async (_request: unknown, callbacks: { onInitSuccess?: () => void }) => {
        callbacks.onInitSuccess?.();
      }
    );

    const secondAttempt = ensureAdsInitialized('test-app-key');
    await expect(secondAttempt).resolves.toBe(true);
    expect(areAdsReady()).toBe(true);

    unsubscribe();
  });

  it('isolates state cleanly via __resetForTests()', async () => {
    mockedInit.mockImplementationOnce(
      async (_request: unknown, callbacks: { onInitSuccess?: () => void }) => {
        callbacks.onInitSuccess?.();
      }
    );

    await expect(ensureAdsInitialized('app-key-1')).resolves.toBe(true);
    expect(areAdsReady()).toBe(true);

    __resetForTests();
    expect(areAdsReady()).toBe(false);

    mockedInit.mockImplementationOnce(
      async (_request: unknown, callbacks: { onInitFailed?: (err: unknown) => void }) => {
        callbacks.onInitFailed?.({ errorCode: 500, errorMessage: 'init error' });
      }
    );

    await expect(ensureAdsInitialized('app-key-2')).resolves.toBe(false);
    expect(areAdsReady()).toBe(false);
  });
});
