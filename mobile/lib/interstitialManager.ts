import { AppState, type NativeEventSubscription } from 'react-native';
import {
  LevelPlayInterstitialAd,
  type LevelPlayInterstitialAdListener,
} from 'unity-levelplay-mediation';
import { LEVELPLAY_INTERSTITIAL_AD_UNIT_ID } from './ads';

const RETRY_DELAYS_MS = [5_000, 15_000, 30_000];
const PREFIX = '[LevelPlay][Interstitial]';

let adInstance: LevelPlayInterstitialAd | null = null;
let isLoaded = false;
let isLoading = false;
let retryAttempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let enabled = false;
let appStateSubscription: NativeEventSubscription | null = null;

function clearRetryTimer() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function scheduleRetry() {
  if (!enabled || retryAttempt >= RETRY_DELAYS_MS.length) {
    return;
  }

  const delayMs = RETRY_DELAYS_MS[retryAttempt];
  retryAttempt += 1;

  if (__DEV__) {
    console.log(
      `${PREFIX} scheduling retry ${retryAttempt}/${RETRY_DELAYS_MS.length} in ${delayMs}ms`
    );
  }

  clearRetryTimer();
  retryTimer = setTimeout(() => {
    retryTimer = null;
    requestLoad();
  }, delayMs);
}

function requestLoad() {
  if (!enabled || !adInstance || isLoaded || isLoading) {
    return;
  }

  isLoading = true;
  if (__DEV__) {
    console.log(`${PREFIX} loadAd`, LEVELPLAY_INTERSTITIAL_AD_UNIT_ID);
  }

  // LevelPlay's loadAd() resolves as soon as the native load starts; the
  // actual outcome arrives asynchronously via onAdLoaded / onAdLoadFailed.
  adInstance.loadAd().catch(error => {
    isLoading = false;
    isLoaded = false;
    if (__DEV__) {
      console.warn(`${PREFIX} loadAd bridge rejected`, error);
    }
    scheduleRetry();
  });
}

function ensureAppStateListener() {
  if (appStateSubscription) return;

  appStateSubscription = AppState.addEventListener('change', state => {
    if (state === 'active' && enabled && !isLoaded && !isLoading) {
      retryAttempt = 0;
      requestLoad();
    }
  });
}

/**
 * Ensures a single shared LevelPlay interstitial instance exists and has a
 * preloaded ad ready for Cart Detail checkout and Scan triggers.
 */
export function ensureInterstitialPreloaded(): void {
  enabled = true;
  ensureAppStateListener();

  if (!adInstance) {
    const ad = new LevelPlayInterstitialAd(LEVELPLAY_INTERSTITIAL_AD_UNIT_ID);
    const listener: LevelPlayInterstitialAdListener = {
      onAdLoaded: () => {
        isLoading = false;
        isLoaded = true;
        retryAttempt = 0;
        clearRetryTimer();
        if (__DEV__) console.log(`${PREFIX} onAdLoaded`);
      },
      onAdLoadFailed: error => {
        isLoading = false;
        isLoaded = false;
        if (__DEV__) {
          console.warn(`${PREFIX} onAdLoadFailed`, {
            adUnitId: error.adUnitId,
            code: error.errorCode,
            message: error.errorMessage,
          });
        }
        scheduleRetry();
      },
      onAdDisplayed: () => {
        isLoaded = false;
        if (__DEV__) console.log(`${PREFIX} onAdDisplayed`);
      },
      onAdDisplayFailed: error => {
        isLoaded = false;
        isLoading = false;
        if (__DEV__) console.warn(`${PREFIX} onAdDisplayFailed`, error);
        retryAttempt = 0;
        scheduleRetry();
      },
      onAdClosed: () => {
        isLoaded = false;
        isLoading = false;
        retryAttempt = 0;
        if (__DEV__) console.log(`${PREFIX} onAdClosed — preloading next`);
        requestLoad();
      },
    };
    ad.setListener(listener);
    adInstance = ad;
    if (__DEV__) console.log(`${PREFIX} instance created`, LEVELPLAY_INTERSTITIAL_AD_UNIT_ID);
  }

  requestLoad();
}

/** Disposes the shared interstitial (e.g. when the user becomes premium). */
export function disposeInterstitial(): void {
  enabled = false;
  clearRetryTimer();
  isLoaded = false;
  isLoading = false;
  retryAttempt = 0;

  if (appStateSubscription) {
    appStateSubscription.remove();
    appStateSubscription = null;
  }

  if (adInstance) {
    const ad = adInstance;
    adInstance = null;
    ad.remove().catch(() => {
      // Instance already gone; nothing to clean up.
    });
  }
}

/**
 * Displays the preloaded interstitial if ready. Never blocks on a cold load:
 * if nothing is ready yet, kicks off a background preload for the next trigger.
 */
export async function showInterstitial(): Promise<boolean> {
  if (!enabled || !adInstance) {
    return false;
  }

  try {
    const ready = await adInstance.isAdReady();
    if (__DEV__) console.log(`${PREFIX} show, ready =`, ready);
    if (!ready) {
      isLoaded = false;
      retryAttempt = 0;
      requestLoad();
      return false;
    }

    isLoaded = false;
    await adInstance.showAd(null);
    if (__DEV__) console.log(`${PREFIX} showAd called`);
    return true;
  } catch (error) {
    if (__DEV__) console.warn(`${PREFIX} show failed`, error);
    return false;
  }
}

/** @internal Resets module state for deterministic unit tests. */
export function __resetForTests(): void {
  disposeInterstitial();
}
