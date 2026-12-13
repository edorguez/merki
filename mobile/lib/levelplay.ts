import { LevelPlay, LevelPlayInitRequest } from 'unity-levelplay-mediation';

let initPromise: Promise<boolean> | null = null;
let ready = false;
let autoRetried = false;
let autoRetryTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const PREFIX = '[LevelPlay]';

function log(message: string, data?: unknown) {
  if (__DEV__) {
    console.log(`${PREFIX} ${message}`, data ?? '');
  }
}

function logError(message: string, data?: unknown) {
  // Kept outside __DEV__: init failures must be visible in production logs too.
  console.warn(`${PREFIX} ${message}`, data ?? '');
}

function notify() {
  listeners.forEach(listener => listener());
}

/** Resolves (or gives up) instead of blocking forever on a hanging bridge call. */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T | void> {
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      log(`${label} timed out after ${ms}ms — continuing`);
      resolve();
    }, ms);
    promise
      .then(value => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(error => {
        clearTimeout(timer);
        logError(`${label} failed`, error);
        resolve();
      });
  });
}

/**
 * Dev builds enable the LevelPlay Integration Test Suite and adapter debug
 * logs. `is_test_suite` metadata must be set before init. Both calls are
 * bounded so a stuck bridge cannot block SDK initialization.
 */
async function prepareDevTools(): Promise<void> {
  if (!__DEV__) return;
  log('enabling dev test tools');
  await Promise.all([
    withTimeout(LevelPlay.setMetaData('is_test_suite', ['enable']), 2_000, 'setMetaData'),
    withTimeout(LevelPlay.setAdaptersDebug(true), 2_000, 'setAdaptersDebug'),
  ]);
  log('dev test tools ready');
}

async function initialize(appKey: string): Promise<boolean> {
  log('init start', { appKey });
  await prepareDevTools();

  return new Promise<boolean>(resolve => {
    let settled = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      ready = value;
      notify();
      resolve(value);
    };

    // Surfaces the "callbacks never fired" case instead of silently staying
    // uninitialized (ads would never mount and nothing would be logged).
    // Calling finish(false) resets initPromise so subsequent retries proceed cleanly.
    watchdogTimer = setTimeout(() => {
      if (!settled) {
        logError('init callback not received after 10s');
        finish(false);
      }
    }, 10_000);

    LevelPlay.init(LevelPlayInitRequest.builder(appKey).build(), {
      onInitSuccess: () => {
        log('init success');
        finish(true);
      },
      onInitFailed: error => {
        logError('init failed', error);
        finish(false);
      },
    }).catch(error => {
      logError('init call rejected', error);
      finish(false);
    });
  });
}

/**
 * Initializes the LevelPlay SDK once per app run. Every caller shares the same
 * promise. A failed attempt is not cached: it is retried once after 10s and
 * whenever the app returns to the foreground (see the root layout).
 */
export function ensureAdsInitialized(appKey: string): Promise<boolean> {
  if (!initPromise) {
    initPromise = initialize(appKey).then(initialized => {
      if (!initialized) {
        initPromise = null;
        if (!autoRetried) {
          autoRetried = true;
          autoRetryTimer = setTimeout(() => {
            autoRetryTimer = null;
            log('retrying init once');
            ensureAdsInitialized(appKey).catch(() => {});
          }, 10_000);
        }
      }
      return initialized;
    });
  }
  return initPromise;
}

/** True once the SDK finished initializing successfully. */
export function areAdsReady(): boolean {
  return ready;
}

export function subscribeAdsReady(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** Opens the LevelPlay Integration Test Suite (dev builds only). */
export function launchTestSuite(): Promise<void> {
  return LevelPlay.launchTestSuite();
}

/** Runs LevelPlay's integration validation and logs the result. */
export function validateIntegration(): Promise<void> {
  return LevelPlay.validateIntegration();
}

/** @internal Resets module state for deterministic unit tests. */
export function __resetForTests(): void {
  if (autoRetryTimer) {
    clearTimeout(autoRetryTimer);
    autoRetryTimer = null;
  }
  initPromise = null;
  ready = false;
  autoRetried = false;
  listeners.clear();
}
