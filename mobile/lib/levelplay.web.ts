/**
 * Web stub: Unity LevelPlay is a native-only SDK. The rest of the ad layer
 * checks `areAdsReady()`, so ads simply never render on web.
 */
const listeners = new Set<() => void>();

export function ensureAdsInitialized(_appKey: string): Promise<boolean> {
  return Promise.resolve(false);
}

export function areAdsReady(): boolean {
  return false;
}

export function subscribeAdsReady(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function launchTestSuite(): Promise<void> {
  return Promise.resolve();
}

export function validateIntegration(): Promise<void> {
  return Promise.resolve();
}
