import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  LevelPlayAdSize,
  LevelPlayBannerAdView,
  type LevelPlayAdError,
  type LevelPlayBannerAdViewListener,
  type LevelPlayBannerAdViewMethods,
} from 'unity-levelplay-mediation';
import { useIsPremium } from '../../store/authStore';
import { LEVELPLAY_BANNER_AD_UNIT_ID } from '../../lib/ads';
import { useAdsReady } from './useAdsReady';
import {
  claimBannerSlot,
  createBannerOwnerId,
  isBannerSlotOwner,
  releaseBannerSlot,
} from './bannerCoordinator';

const AD_SIZE = LevelPlayAdSize.BANNER;
const BANNER_HEIGHT = 50;
const RETRY_DELAYS_MS = [8_000, 16_000];
const REMOUNT_GAP_MS = 180;

type AdStatus = 'pending' | 'loaded' | 'failed';

export interface AdBannerProps {
  /** Short screen identifier used in dev diagnostics (e.g. "home", "history"). */
  screen?: string;
  /** Optional style applied to the wrapper ONLY while an ad is visible. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Standard 320x50 LevelPlay banner rendered bare (no card or chrome) and
 * centered inside the available width.
 *
 * - While pending/failed, the wrapper collapses to height 0 (`overflow: hidden`)
 *   so free users never see an empty slot. `justifyContent: 'flex-start'` keeps
 *   the child at y=0 so expanding to 50px does not shift coordinates.
 * - `loadAd()` is guarded so it runs strictly once per native banner instance
 *   (expanding the wrapper or surrounding list reflows will not trigger
 *   duplicate loads).
 * - Explicit `destroy()` runs on blur/unmount while the native ref is still
 *   live, and `bannerCoordinator` enforces a short handoff gap so sibling tabs
 *   never contend for the same LevelPlay banner ad unit simultaneously.
 * - A failed background auto-refresh never collapses an already-loaded banner.
 */
export function AdBanner({ screen = 'default', style }: AdBannerProps) {
  const { isPremium, isResolved } = useIsPremium();
  const isAdsReady = useAdsReady();
  const isFocused = useIsFocused();

  const ownerIdRef = useRef<number>(0);
  if (ownerIdRef.current === 0) {
    ownerIdRef.current = createBannerOwnerId();
  }

  const bannerRef = useRef<LevelPlayBannerAdViewMethods>(null);
  const hasRequestedLoadRef = useRef(false);
  const statusRef = useRef<AdStatus>('pending');
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldShowRef = useRef(false);

  const [canMountNative, setCanMountNative] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const [status, setStatus] = useState<AdStatus>('pending');

  const shouldShow = !isPremium && isResolved && isAdsReady && isFocused;
  shouldShowRef.current = shouldShow;

  const updateStatus = useCallback((next: AdStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearRetryTimers = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (remountTimerRef.current) {
      clearTimeout(remountTimerRef.current);
      remountTimerRef.current = null;
    }
  }, []);

  const destroyCurrentBanner = useCallback(() => {
    const instance = bannerRef.current;
    if (!instance) return;
    if (__DEV__) {
      console.log(`[LevelPlay][AdBanner:${screen}] destroy`);
    }
    instance.destroy();
  }, [screen]);

  useEffect(() => {
    const ownerId = ownerIdRef.current;

    if (!shouldShow) {
      if (__DEV__) {
        console.log(`[LevelPlay][AdBanner:${screen}] hidden`, {
          isPremium,
          isResolved,
          isAdsReady,
          isFocused,
        });
      }
      return;
    }

    const delayMs = claimBannerSlot(ownerId);
    let cancelled = false;
    let handoffTimer: ReturnType<typeof setTimeout> | null = null;

    const mountFresh = () => {
      if (cancelled || !isBannerSlotOwner(ownerId)) return;
      hasRequestedLoadRef.current = false;
      retryCountRef.current = 0;
      updateStatus('pending');
      setMountKey(k => k + 1);
      setCanMountNative(true);
      if (__DEV__) {
        console.log(`[LevelPlay][AdBanner:${screen}] mounting`, LEVELPLAY_BANNER_AD_UNIT_ID);
      }
    };

    if (delayMs > 0) {
      if (__DEV__) {
        console.log(`[LevelPlay][AdBanner:${screen}] waiting ${delayMs}ms for banner handoff`);
      }
      handoffTimer = setTimeout(mountFresh, delayMs);
    } else {
      mountFresh();
    }

    return () => {
      cancelled = true;
      if (handoffTimer) clearTimeout(handoffTimer);
      clearRetryTimers();
      destroyCurrentBanner();
      releaseBannerSlot(ownerId);
      hasRequestedLoadRef.current = false;
      setCanMountNative(false);
      updateStatus('pending');
    };
  }, [
    shouldShow,
    screen,
    isPremium,
    isResolved,
    isAdsReady,
    isFocused,
    clearRetryTimers,
    destroyCurrentBanner,
    updateStatus,
  ]);

  const handleAdLoaded = useCallback(() => {
    clearRetryTimers();
    retryCountRef.current = 0;
    if (__DEV__) {
      console.log(`[LevelPlay][AdBanner:${screen}] loaded`, LEVELPLAY_BANNER_AD_UNIT_ID);
    }
    updateStatus('loaded');
  }, [clearRetryTimers, screen, updateStatus]);

  const handleAdDisplayed = useCallback(() => {
    if (__DEV__) {
      console.log(`[LevelPlay][AdBanner:${screen}] displayed`, LEVELPLAY_BANNER_AD_UNIT_ID);
    }
  }, [screen]);

  const handleAdDisplayFailed = useCallback(
    (_adInfo: unknown, error: LevelPlayAdError) => {
      if (__DEV__) {
        console.warn(`[LevelPlay][AdBanner:${screen}] display failed`, {
          adUnitId: error.adUnitId,
          code: error.errorCode,
          message: error.errorMessage,
        });
      }
    },
    [screen]
  );

  const handleAdLoadFailed = useCallback(
    (error: LevelPlayAdError) => {
      if (__DEV__) {
        console.warn(`[LevelPlay][AdBanner:${screen}] load failed`, {
          adUnitId: error.adUnitId,
          code: error.errorCode,
          message: error.errorMessage,
          wasLoaded: statusRef.current === 'loaded',
        });
      }

      // A failed background auto-refresh must not collapse an already-visible ad.
      if (statusRef.current === 'loaded') {
        return;
      }

      updateStatus('failed');

      const attemptIndex = retryCountRef.current;
      if (attemptIndex >= RETRY_DELAYS_MS.length || !shouldShowRef.current) {
        return;
      }

      const retryDelayMs = RETRY_DELAYS_MS[attemptIndex];
      retryCountRef.current = attemptIndex + 1;

      if (__DEV__) {
        console.log(
          `[LevelPlay][AdBanner:${screen}] scheduling retry ${retryCountRef.current}/${RETRY_DELAYS_MS.length} in ${retryDelayMs}ms`
        );
      }

      clearRetryTimers();
      retryTimerRef.current = setTimeout(() => {
        if (!shouldShowRef.current || !isBannerSlotOwner(ownerIdRef.current)) {
          return;
        }
        destroyCurrentBanner();
        hasRequestedLoadRef.current = false;
        setCanMountNative(false);
        remountTimerRef.current = setTimeout(() => {
          if (!shouldShowRef.current || !isBannerSlotOwner(ownerIdRef.current)) {
            return;
          }
          updateStatus('pending');
          setMountKey(k => k + 1);
          setCanMountNative(true);
        }, REMOUNT_GAP_MS);
      }, retryDelayMs);
    },
    [clearRetryTimers, destroyCurrentBanner, screen, updateStatus]
  );

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      if (width <= 0 || height <= 0 || hasRequestedLoadRef.current) {
        return;
      }
      hasRequestedLoadRef.current = true;
      if (__DEV__) {
        console.log(`[LevelPlay][AdBanner:${screen}] loadAd`, {
          adUnitId: LEVELPLAY_BANNER_AD_UNIT_ID,
          width,
          height,
        });
      }
      bannerRef.current?.loadAd();
    },
    [screen]
  );

  const listener = useMemo<LevelPlayBannerAdViewListener>(
    () => ({
      onAdLoaded: handleAdLoaded,
      onAdLoadFailed: handleAdLoadFailed,
      onAdDisplayed: handleAdDisplayed,
      onAdDisplayFailed: handleAdDisplayFailed,
    }),
    [handleAdLoaded, handleAdLoadFailed, handleAdDisplayed, handleAdDisplayFailed]
  );

  if (!canMountNative) {
    return null;
  }

  const isVisible = shouldShow && status === 'loaded';

  return (
    <View
      collapsable={false}
      style={[
        styles.wrapper,
        isVisible ? styles.visible : styles.collapsed,
        isVisible ? style : null,
      ]}
      pointerEvents={isVisible ? 'auto' : 'none'}
    >
      <LevelPlayBannerAdView
        key={mountKey}
        ref={bannerRef}
        adUnitId={LEVELPLAY_BANNER_AD_UNIT_ID}
        adSize={AD_SIZE}
        placementName={null}
        listener={listener}
        onLayout={handleLayout}
        style={styles.banner}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
    // Clip to wrapper height so the loading native view takes 0px vertically
    // until onAdLoaded expands it, without shifting the child's y coordinate.
    overflow: 'hidden',
  },
  visible: {
    height: BANNER_HEIGHT,
  },
  // On Android Fabric, avoid opacity: 0 (alpha=0f) on the parent while loading
  // because overflow:hidden + height:0 already hides the slot without
  // triggering zero-alpha viewability/compositing drops.
  collapsed: {
    height: 0,
    ...(Platform.OS === 'ios' ? { opacity: 0 } : null),
  },
  banner: {
    width: AD_SIZE.width,
    height: AD_SIZE.height,
  },
});
