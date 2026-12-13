/**
 * Web stub: Unity LevelPlay is a native-only SDK. Interstitial ads are no-ops on web.
 */

export function ensureInterstitialPreloaded(): void {}

export function disposeInterstitial(): void {}

export async function showInterstitial(): Promise<boolean> {
  return false;
}

/** @internal Resets module state for deterministic unit tests. */
export function __resetForTests(): void {}
