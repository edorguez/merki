import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  withRepeat,
  withSequence,
  withDelay,
  cancelAnimation,
  interpolate,
  Easing,
} from 'react-native-reanimated';

const EASE_OUT = Easing.out(Easing.cubic);

let reducedMotion = false;
let reducedMotionInitialized = false;
const reducedMotionListeners = new Set<() => void>();

function initReducedMotionStore(): void {
  if (reducedMotionInitialized) return;
  reducedMotionInitialized = true;

  AccessibilityInfo.isReduceMotionEnabled()
    .then(enabled => {
      if (reducedMotion !== enabled) {
        reducedMotion = enabled;
        reducedMotionListeners.forEach(listener => listener());
      }
    })
    .catch(() => {});

  AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
    if (reducedMotion !== enabled) {
      reducedMotion = enabled;
      reducedMotionListeners.forEach(listener => listener());
    }
  });
}

function subscribeReducedMotion(listener: () => void): () => void {
  initReducedMotionStore();
  reducedMotionListeners.add(listener);
  return () => {
    reducedMotionListeners.delete(listener);
  };
}

const getReducedMotionSnapshot = () => reducedMotion;
const getReducedMotionServerSnapshot = () => false;

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
}

export function useFadeSlideIn(opts?: { delay?: number; distance?: number; duration?: number }) {
  const { delay = 0, distance = 16, duration = 400 } = opts ?? {};
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (reduced) {
      hasAnimatedRef.current = true;
      cancelAnimation(progress);
      progress.set(1);
      return;
    }
    if (hasAnimatedRef.current) return;
    hasAnimatedRef.current = true;
    progress.set(0);
    progress.set(withDelay(delay, withTiming(1, { duration, easing: EASE_OUT })));
  }, [delay, duration, reduced, progress]);

  useEffect(() => {
    return () => cancelAnimation(progress);
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.get();
    return {
      opacity: t,
      transform: [{ translateY: (1 - t) * distance }],
    };
  });

  return animatedStyle;
}

export function useScaleIn(opts?: { delay?: number; from?: number }) {
  const { delay = 0, from = 0.5 } = opts ?? {};
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (reduced) {
      hasAnimatedRef.current = true;
      cancelAnimation(progress);
      progress.set(1);
      return;
    }
    if (hasAnimatedRef.current) return;
    hasAnimatedRef.current = true;
    progress.set(0);
    progress.set(withDelay(delay, withSpring(1, { damping: 12, stiffness: 180, mass: 0.9 })));
  }, [delay, reduced, progress]);

  useEffect(() => {
    return () => cancelAnimation(progress);
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const t = progress.get();
    return {
      opacity: t,
      transform: [{ scale: from + (1 - from) * t }],
    };
  });

  return animatedStyle;
}

export function usePulse(opts?: { min?: number; max?: number; duration?: number }) {
  const { min = 0.55, max = 1, duration = 1100 } = opts ?? {};
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      progress.set(max);
      return;
    }
    progress.set(min);
    progress.set(
      withRepeat(withTiming(max, { duration, easing: Easing.inOut(Easing.ease) }), -1, true)
    );
    return () => cancelAnimation(progress);
  }, [min, max, duration, reduced, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));

  return animatedStyle;
}

export function useFloat(opts?: { distance?: number; duration?: number; enabled?: boolean }) {
  const { distance = 6, duration = 2600, enabled = true } = opts ?? {};
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!enabled || reduced) {
      progress.set(0);
      return;
    }
    progress.set(0);
    progress.set(
      withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.ease) }), -1, true)
    );
    return () => cancelAnimation(progress);
  }, [enabled, distance, duration, reduced, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.get(), [0, 1], [0, -distance]) }],
  }));

  return animatedStyle;
}

export function useHeartbeat(opts?: { to?: number; beat?: number; rest?: number }) {
  const { to = 1.12, beat = 200, rest = 2480 } = opts ?? {};
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      progress.set(1);
      return;
    }
    progress.set(1);
    progress.set(
      withRepeat(
        withSequence(
          withTiming(to, { duration: beat, easing: Easing.out(Easing.quad) }),
          withTiming(1, { duration: beat * 1.6, easing: Easing.inOut(Easing.quad) }),
          withDelay(rest, withTiming(1, { duration: 0 }))
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(progress);
  }, [to, beat, rest, reduced, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: progress.get() }],
  }));

  return animatedStyle;
}
