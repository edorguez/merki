import { useCallback } from 'react';

/**
 * Web stub: Unity LevelPlay is a native-only SDK, so interstitials never show
 * on web (same behaviour as before the migration).
 */
export function useInterstitialAd() {
  const show = useCallback(async (): Promise<void> => {}, []);
  return { show };
}
