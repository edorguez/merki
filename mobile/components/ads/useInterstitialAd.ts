import { useCallback, useEffect } from 'react';
import { useIsPremium } from '../../store/authStore';
import {
  disposeInterstitial,
  ensureInterstitialPreloaded,
  showInterstitial,
} from '../../lib/interstitialManager';
import { useAdsReady } from './useAdsReady';

/**
 * React hook over the single shared LevelPlay interstitial manager.
 *
 * Preloads once SDK + non-premium status are resolved, shares the same native
 * interstitial across Cart Detail and Scan (preventing duplicate instances for
 * the same ad unit), and disposes immediately if the user becomes premium.
 */
export function useInterstitialAd() {
  const { isPremium, isResolved } = useIsPremium();
  const isAdsReady = useAdsReady();

  useEffect(() => {
    if (!isResolved) return;

    if (isPremium) {
      disposeInterstitial();
      return;
    }

    if (isAdsReady) {
      ensureInterstitialPreloaded();
    }
  }, [isPremium, isResolved, isAdsReady]);

  const show = useCallback(async (): Promise<void> => {
    if (isPremium || !isResolved) {
      return;
    }
    await showInterstitial();
  }, [isPremium, isResolved]);

  return { show };
}
