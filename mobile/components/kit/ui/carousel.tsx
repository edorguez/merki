import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { cnProps, alpha, useKit } from '@/lib/kit';

export type CarouselEffect = 'scale' | 'coverflow' | 'flat';
export type CarouselPagination = 'dots' | 'expanding' | 'bar' | 'none';

export interface CarouselRenderInfo<T> {
  item: T;
  index: number;
  /** -1 … 0 … 1 as the slide moves from the right edge, through the centre, to the left. Native-driver friendly. */
  progress: Animated.AnimatedInterpolation<number>;
  /** Width of the slide in points. */
  width: number;
}

export interface CarouselProps<T> {
  data: readonly T[];
  renderItem: (info: CarouselRenderInfo<T>) => React.ReactNode;
  keyExtractor?: (item: T, index: number) => string;
  /** Slide width: a fraction of the carousel (≤ 1) or points (default 0.82, capped at 460pt). */
  itemWidth?: number;
  /** Slide height (default 200), or 'auto' to fit the tallest slide. */
  height?: number | 'auto';
  /** Space between slides (default 12). */
  gap?: number;
  /** How neighbouring slides look. */
  effect?: CarouselEffect;
  pagination?: CarouselPagination;
  /**
   * Advance automatically — `true` = every 3.5s, or a number of ms. Pauses while touched;
   * the timer restarts whenever the active index changes (swipe, dots, or controlled `index`).
   */
  autoplay?: boolean | number;
  /** Autoplay wraps from the last slide to the first (default true). */
  loop?: boolean;
  /**
   * Controlled active slide. Pass with `onIndexChange` (and omit `defaultIndex` for full control).
   * When set, the carousel scrolls to this index whenever it changes — keep it in sync from
   * `onIndexChange` or autoplay will appear to fight the parent state.
   */
  index?: number;
  /** Uncontrolled initial slide (ignored when `index` is set). */
  defaultIndex?: number;
  onIndexChange?: (index: number) => void;
  /** Colour of the active dot / bar (default: theme accent). */
  accent?: string;
  style?: StyleProp<ViewStyle>;
  /** Tailwind classes on the root (NativeWind / Uniwind). */
  testID?: string;
  className?: string | undefined;
}

/**
 * Snapping horizontal carousel. Neighbours shrink, fade or tilt with the scroll position
 * (native-driven), with dots, expanding dots or a progress bar, and optional autoplay.
 */
export function Carousel<T>({
  data,
  renderItem,
  keyExtractor,
  itemWidth = 0.82,
  height = 200,
  gap = 12,
  effect = 'scale',
  pagination = 'dots',
  autoplay,
  loop = true,
  index: indexProp,
  defaultIndex = 0,
  onIndexChange,
  accent,
  style,
  testID,
  className,
}: CarouselProps<T>) {
  const { colors, radius, labels } = useKit();
  const tint = accent ?? colors.accent;
  const [W, setW] = useState(0);
  const itemW = W ? Math.min(W, itemWidth <= 1 ? Math.min(W * itemWidth, 460) : itemWidth) : 0;
  const step = itemW + gap;
  const side = (W - itemW) / 2;
  const n = data.length;

  const controlled = indexProp !== undefined;
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  // Native value drives transforms; the JS mirror drives the expanding dots' width.
  const [scrollX] = useState(() => new Animated.Value(0));
  const [scrollJS] = useState(() => new Animated.Value(0));
  const [uncontrolledIndex, setUncontrolledIndex] = useState(defaultIndex);
  const index = controlled ? Math.max(0, Math.min(n - 1, indexProp)) : uncontrolledIndex;
  const indexRef = useRef(index);
  useLayoutEffect(() => {
    indexRef.current = index;
  });
  const touching = useRef(false);
  const [resume, setResume] = useState(0);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    []
  );
  const measured = useRef(false);

  const goTo = useCallback(
    (i: number, animated = true) => {
      if (!step) return;
      ref.current?.scrollTo({ x: Math.max(0, Math.min(n - 1, i)) * step, animated });
    },
    [step, n]
  );

  // Jump to the active slide once measured; keep scroll aligned with controlled `index`.
  useEffect(() => {
    if (!step) return;
    const animated = measured.current;
    measured.current = true;
    goTo(indexRef.current, animated);
  }, [step, goTo]);

  useEffect(() => {
    if (!controlled || !step || touching.current) return;
    goTo(indexProp);
  }, [controlled, indexProp, step, goTo]);

  // Autoplay — restarts whenever the slide changes (or touch ends), so a swipe resets the clock.
  const interval = autoplay === true ? 3500 : typeof autoplay === 'number' ? autoplay : 0;
  useEffect(() => {
    if (!interval || !step || n < 2) return;
    const id = setTimeout(() => {
      if (touching.current) return;
      const next = indexRef.current + 1;
      if (next < n) goTo(next);
      else if (loop) goTo(0);
    }, interval);
    return () => clearTimeout(id);
  }, [interval, step, n, loop, index, resume, goTo]);

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: true,
    listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      if (pagination === 'expanding') scrollJS.setValue(x);
      if (!step) return;
      const i = Math.max(0, Math.min(n - 1, Math.round(x / step)));
      if (i !== indexRef.current) {
        indexRef.current = i;
        if (!controlled) setUncontrolledIndex(i);
        onIndexChange?.(i);
      }
      // The web has no snapToInterval momentum: settle on the nearest slide once scrolling stops.
      if (Platform.OS === 'web') {
        if (settle.current) clearTimeout(settle.current);
        settle.current = setTimeout(() => {
          if (Math.abs(x - i * step) > 1) goTo(i);
        }, 140);
      }
    },
  });

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== W) setW(w);
  };

  const progressFor = (i: number) =>
    scrollX.interpolate({
      inputRange: [(i - 1) * step, i * step, (i + 1) * step],
      outputRange: [-1, 0, 1],
      extrapolate: 'clamp',
    });

  const effectStyle = (
    p: Animated.AnimatedInterpolation<number>
  ): Animated.WithAnimatedValue<ViewStyle> => {
    if (effect === 'scale')
      return {
        opacity: p.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.55, 1, 0.55] }),
        transform: [
          { scale: p.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.88, 1, 0.88] }) },
        ],
      };
    if (effect === 'coverflow')
      return {
        opacity: p.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.7, 1, 0.7] }),
        transform: [
          { perspective: 900 },
          {
            rotateY: p.interpolate({
              inputRange: [-1, 0, 1],
              outputRange: ['32deg', '0deg', '-32deg'],
            }),
          },
          { scale: p.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.86, 1, 0.86] }) },
        ],
      };
    return {};
  };

  return (
    <View testID={testID} {...cnProps(className)} style={style} onLayout={onLayout}>
      <View style={{ height }}>
        {W ? (
          <Animated.ScrollView
            ref={ref}
            keyboardShouldPersistTaps="handled"
            horizontal
            style={height === 'auto' ? styles.autoHeight : undefined}
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={step}
            snapToAlignment="start"
            disableIntervalMomentum
            scrollEventThrottle={16}
            onScroll={onScroll}
            onScrollBeginDrag={() => (touching.current = true)}
            onScrollEndDrag={() => {
              touching.current = false;
              setResume(r => r + 1);
            }}
            contentContainerStyle={{ paddingHorizontal: side }}
            accessibilityRole="adjustable"
            accessibilityValue={{
              min: 1,
              max: n,
              now: index + 1,
              text: `Tarjeta ${index + 1} de ${n}`,
            }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={e =>
              goTo(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))
            }
          >
            {data.map((item, i) => {
              const progress = progressFor(i);
              return (
                <Animated.View
                  key={keyExtractor ? keyExtractor(item, i) : i}
                  style={[
                    styles.slide,
                    {
                      width: itemW,
                      height,
                      marginRight: i === n - 1 ? 0 : gap,
                      borderRadius: height === 'auto' ? 0 : radius.xl,
                      backgroundColor: height === 'auto' ? 'transparent' : colors.muted,
                    },
                    effectStyle(progress),
                  ]}
                >
                  {renderItem({ item, index: i, progress, width: itemW })}
                </Animated.View>
              );
            })}
          </Animated.ScrollView>
        ) : null}
      </View>

      {pagination !== 'none' && n > 1 ? (
        <View style={styles.pager}>
          {pagination === 'bar' ? (
            <BarPager
              n={n}
              scrollX={scrollX}
              step={step}
              tint={tint}
              track={alpha(colors.mutedForeground, 0.22)}
            />
          ) : (
            data.map((_, i) => (
              <Pressable
                key={i}
                hitSlop={{ top: 14, bottom: 14, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={labels.goToSlide(i + 1)}
                accessibilityState={{ selected: i === index }}
                onPress={() => goTo(i)}
              >
                {pagination === 'expanding' ? (
                  <Animated.View
                    style={[
                      styles.dot,
                      {
                        width: scrollJS.interpolate({
                          inputRange: [(i - 1) * step, i * step, (i + 1) * step],
                          outputRange: [7, 24, 7],
                          extrapolate: 'clamp',
                        }),
                        backgroundColor: scrollJS.interpolate({
                          inputRange: [(i - 1) * step, i * step, (i + 1) * step],
                          outputRange: [
                            alpha(colors.mutedForeground, 0.35),
                            tint,
                            alpha(colors.mutedForeground, 0.35),
                          ],
                          extrapolate: 'clamp',
                        }),
                      },
                    ]}
                  />
                ) : (
                  <View style={styles.dotSlot}>
                    <View
                      style={[styles.dot, { backgroundColor: alpha(colors.mutedForeground, 0.3) }]}
                    />
                    <Animated.View
                      style={[
                        styles.dot,
                        styles.dotOn,
                        {
                          backgroundColor: tint,
                          opacity: progressFor(i).interpolate({
                            inputRange: [-1, 0, 1],
                            outputRange: [0, 1, 0],
                          }),
                          transform: [
                            {
                              scale: progressFor(i).interpolate({
                                inputRange: [-1, 0, 1],
                                outputRange: [0.6, 1.15, 0.6],
                              }),
                            },
                          ],
                        },
                      ]}
                    />
                  </View>
                )}
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

function BarPager({
  n,
  scrollX,
  step,
  tint,
  track,
}: {
  n: number;
  scrollX: Animated.Value;
  step: number;
  tint: string;
  track: string;
}) {
  const { radius } = useKit();
  const trackW = Math.min(180, n * 28);
  const thumbW = trackW / n;
  return (
    <View
      style={[
        styles.track,
        { width: trackW, borderRadius: radius.capsule(4), backgroundColor: track },
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            width: thumbW,
            borderRadius: radius.capsule(4),
            backgroundColor: tint,
            transform: [
              {
                translateX: scrollX.interpolate({
                  inputRange: [0, Math.max(1, (n - 1) * step)],
                  outputRange: [0, trackW - thumbW],
                  extrapolate: 'clamp',
                }),
              },
            ],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  autoHeight: { flexGrow: 0, flexShrink: 0 },
  slide: { overflow: 'hidden' },
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 14,
    height: 8,
  },
  dotSlot: { width: 7, height: 7 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOn: { position: 'absolute', top: 0, left: 0 },
  track: { height: 4, overflow: 'hidden' },
  thumb: { height: 4 },
});
