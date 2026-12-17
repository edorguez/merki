import React, {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';

import { cnProps, alpha, motion, readableOn, useKit, usePanResponder } from '@/lib/kit';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK = 'M6 12.5l4 4L18.5 8';
const CHECK_LEN = 18;
const CROSS = 'M8 8l8 8M16 8l-8 8';
const NUDGE_EVERY = 2800;
// Controls stop growing at iOS's largest standard text size (xxxL ≈ 1.35×) so they keep their shape;
// content text scales all the way.
const FONT_CAP = 1.35;

export type SlideToConfirmVariant = 'default' | 'gradient' | 'outline' | 'compact';

export interface SlideToConfirmHandle {
  /** Slides the thumb back to the start so it can be used again. */
  reset: () => void;
}

export interface SlideToConfirmProps {
  /** Text in the track, e.g. "Slide to pay". It shimmers and fades as you drag. */
  label?: string;
  /** Text shown once confirmed. */
  confirmedLabel?: string;
  /**
   * Called when the thumb reaches the end. Return a promise to show a spinner until it settles;
   * a rejection shakes the track, flashes the danger colour and slides back.
   */
  onConfirm?: () => void | Promise<unknown>;
  /**
   * `default` tinted track · `gradient` two-tone accent track with a white thumb ·
   * `outline` transparent track with a tinted hairline · `compact` 48pt tall for toolbars and sheets.
   */
  variant?: SlideToConfirmVariant;
  /** Highlight colour (default: theme accent). Only `variant="gradient"` derives a second tone from it. */
  accent?: string;
  /** Custom thumb icon (default: animated chevrons). */
  icon?: React.ReactNode;
  /** Slide back automatically this many ms after confirming. Omit to stay confirmed until `reset()`. */
  resetAfter?: number;
  /** Fraction of the track the thumb must pass to confirm on release (0–1). */
  threshold?: number;
  disabled?: boolean;
  /** Haptic ticks at 25 / 50 / 75 %, success on confirm, error on failure (expo-haptics). */
  haptics?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Tailwind classes on the root (NativeWind / Uniwind). */
  className?: string | undefined;
}

type Phase = 'idle' | 'working' | 'done' | 'error';

/**
 * "Slide to pay / unlock" track: drag the thumb (touch or mouse) to the end to confirm. The label
 * shimmers and fades, a glowing trail follows the thumb towards a target that lights up, an early
 * release springs back, success draws a check and a rejected `onConfirm` shakes the track.
 */
export const SlideToConfirm = forwardRef<SlideToConfirmHandle, SlideToConfirmProps>(
  function SlideToConfirm(
    {
      label: labelProp,
      confirmedLabel: confirmedLabelProp,
      onConfirm,
      variant = 'default',
      accent,
      icon,
      resetAfter,
      threshold = 0.82,
      disabled,
      haptics = true,
      style,
      className,
    },
    ref
  ) {
    const { colors, radius, font, labels } = useKit();
    const label = labelProp ?? labels.slideToConfirm;
    const confirmedLabel = confirmedLabelProp ?? labels.confirmed;
    const ff = font.family ? { fontFamily: font.family } : null;
    const gid = 'stc' + useId().replace(/[^a-zA-Z0-9]/g, '');
    const tint = accent ?? colors.accent;
    const onTint = accent ? readableOn(tint) : colors.accentForeground;
    const compact = variant === 'compact';
    const gradient = variant === 'gradient';
    // Second tone for the opt-in gradient look only; every other look stays one solid colour.
    const tint2 = gradient ? companion(tint) : tint;
    const outline = variant === 'outline';
    const H = compact ? 48 : 64;
    const PAD = compact ? 4 : 6;
    const THUMB = H - PAD * 2;
    const ICON = compact ? 18 : 22;
    const R = radius.capsule(H);

    const [trackW, setTrackW] = useState(0);
    const [labelW, setLabelW] = useState(0);
    const [phase, setPhase] = useState<Phase>('idle');
    const [dragging, setDragging] = useState(false);
    const [reduceMotion, setReduceMotion] = useState(false);
    const maxX = Math.max(0, trackW - THUMB - PAD * 2);

    // All native-driven (transform / opacity).
    const [x] = useState(() => new Animated.Value(0));
    const [nudge] = useState(() => new Animated.Value(0));
    const [grab] = useState(() => new Animated.Value(1));
    const [done] = useState(() => new Animated.Value(0));
    const [shimmer] = useState(() => new Animated.Value(0));
    const [spin] = useState(() => new Animated.Value(0));
    const [shake] = useState(() => new Animated.Value(0));
    const [flash] = useState(() => new Animated.Value(0));
    // JS-driven (svg stroke) — separate value, separate node.
    const [draw] = useState(() => new Animated.Value(0));

    const state = useRef({ maxX: 0, phase: 'idle' as Phase, disabled: false, threshold, haptics });
    useLayoutEffect(() => {
      state.current = { maxX, phase, disabled: !!disabled, threshold, haptics };
    });
    const mounted = useRef(true);
    const startX = useRef(0);
    const tick = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      mounted.current = true;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(shimmer, {
            toValue: 1,
            duration: 1800,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(500),
          Animated.timing(shimmer, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => {
        mounted.current = false;
        loop.stop();
        if (timer.current) clearTimeout(timer.current);
      };
    }, [shimmer]);

    useEffect(() => {
      let alive = true;
      AccessibilityInfo.isReduceMotionEnabled()
        .then(v => alive && setReduceMotion(v))
        .catch(() => {});
      const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v: boolean) =>
        setReduceMotion(v)
      );
      return () => {
        alive = false;
        sub?.remove();
      };
    }, []);

    // Idle nudge: a small hop to the right every few seconds while nobody touches it.
    const canNudge = phase === 'idle' && !disabled && !dragging && !reduceMotion && maxX > 0;
    useEffect(() => {
      if (!canNudge) return;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(NUDGE_EVERY),
          Animated.timing(nudge, {
            toValue: 9,
            duration: 200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.spring(nudge, { toValue: 0, useNativeDriver: true, ...motion.bouncy }),
        ])
      );
      loop.start();
      return () => {
        loop.stop();
        Animated.spring(nudge, { toValue: 0, useNativeDriver: true, ...motion.snappy }).start();
      };
    }, [canNudge, nudge]);

    const buzz = (fn: () => Promise<void>) => {
      if (state.current.haptics) fn().catch(() => {});
    };

    const reset = () => {
      if (timer.current) clearTimeout(timer.current);
      setPhase('idle');
      Animated.parallel([
        Animated.timing(done, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(flash, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.spring(x, { toValue: 0, useNativeDriver: true, ...motion.gentle }),
        Animated.timing(draw, { toValue: 0, duration: 120, useNativeDriver: false }),
      ]).start();
    };
    useImperativeHandle(ref, () => ({ reset }));

    const finish = () => {
      if (!mounted.current) return;
      setPhase('done');
      buzz(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      Animated.parallel([
        Animated.timing(done, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(draw, {
          toValue: 1,
          duration: 380,
          delay: 60,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start();
      if (resetAfter != null)
        timer.current = setTimeout(() => mounted.current && reset(), resetAfter);
    };

    const fail = () => {
      if (!mounted.current) return;
      setPhase('error');
      buzz(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
      shake.setValue(0);
      Animated.parallel([
        Animated.sequence([
          Animated.timing(flash, { toValue: 1, duration: 120, useNativeDriver: true }),
          Animated.timing(flash, { toValue: 0, duration: 420, delay: 360, useNativeDriver: true }),
        ]),
        Animated.sequence(
          [10, -9, 7, -5, 3, 0].map(v =>
            Animated.timing(shake, { toValue: v, duration: 55, useNativeDriver: true })
          )
        ),
      ]).start(() => mounted.current && reset());
    };

    const confirm = async () => {
      if (state.current.phase !== 'idle') return;
      setPhase('working');
      buzz(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      Animated.spring(x, {
        toValue: state.current.maxX,
        useNativeDriver: true,
        ...motion.snappy,
      }).start();
      const result = onConfirm?.();
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        spin.setValue(0);
        // Web has no native driver, and Animated.loop then plays a native-driver timing only once.
        const loop = Animated.loop(
          Animated.timing(spin, {
            toValue: 1,
            duration: 750,
            easing: Easing.linear,
            useNativeDriver: Platform.OS !== 'web',
          })
        );
        loop.start();
        try {
          await result;
          loop.stop();
          finish();
        } catch {
          loop.stop();
          fail();
        }
      } else {
        finish();
      }
    };
    const confirmRef = useRef(confirm);
    useLayoutEffect(() => {
      confirmRef.current = confirm;
    });

    const release = () => {
      setDragging(false);
      Animated.spring(grab, { toValue: 1, useNativeDriver: true, ...motion.bouncy }).start();
    };

    const pan = usePanResponder({
      onStartShouldSetPanResponder: () => state.current.phase === 'idle' && !state.current.disabled,
      onMoveShouldSetPanResponder: (_, g) =>
        state.current.phase === 'idle' &&
        !state.current.disabled &&
        Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        setDragging(true);
        x.stopAnimation(v => {
          startX.current = v;
        });
        tick.current = 0;
        Animated.spring(grab, { toValue: 1.08, useNativeDriver: true, ...motion.bouncy }).start();
      },
      onPanResponderMove: (_, g) => {
        const m = state.current.maxX;
        const pos = Math.max(0, Math.min(m, startX.current + g.dx));
        x.setValue(pos);
        // Selection tick each time the drag crosses 25 / 50 / 75 %.
        const step = m > 0 ? Math.min(3, Math.floor((pos / m) * 4)) : 0;
        if (step !== tick.current) {
          tick.current = step;
          buzz(() => Haptics.selectionAsync());
        }
      },
      onPanResponderRelease: (_, g) => {
        release();
        const { maxX: m, threshold: t } = state.current;
        const pos = Math.max(0, Math.min(m, startX.current + g.dx));
        if (m > 0 && (pos >= m * t || (g.vx > 1.1 && pos > m * 0.45))) confirmRef.current();
        else
          Animated.spring(x, {
            toValue: 0,
            velocity: g.vx,
            useNativeDriver: true,
            ...motion.bouncy,
          }).start();
      },
      onPanResponderTerminate: () => {
        release();
        Animated.spring(x, { toValue: 0, useNativeDriver: true, ...motion.gentle }).start();
      },
    });

    // Native interpolations of the drag position.
    const range = Math.max(1, maxX);
    const pos = Animated.add(x, nudge);
    const progress = x.interpolate({
      inputRange: [0, range],
      outputRange: [0, 1],
      extrapolate: 'clamp',
    });
    const labelOpacity = progress.interpolate({
      inputRange: [0, 0.6],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });
    const labelShift = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 24] });
    const notDone = done.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

    const trackBg = gradient
      ? tint
      : compact
        ? colors.muted
        : outline
          ? 'transparent'
          : alpha(tint, 0.1);
    const labelColor = gradient ? alpha(onTint, 0.66) : colors.mutedForeground;
    const shineColor = gradient ? onTint : outline ? tint : colors.foreground;
    const thumbBg = gradient ? '#ffffff' : outline ? alpha(tint, 0.14) : tint;
    const thumbFg = gradient || outline ? tint : onTint;
    const trailHead = gradient ? '#ffffff' : tint;
    const trailTail = gradient ? '#ffffff' : tint;
    const glowColor = gradient ? alpha('#ffffff', 0.5) : alpha(tint, 0.4);
    const hintColor = gradient ? onTint : tint;

    const fontSize = compact ? 14 : 16;
    const windowW = 56;
    const sweep = shimmer.interpolate({
      inputRange: [0, 1],
      outputRange: [-windowW, Math.max(labelW, 1) + windowW],
    });
    const counter = Animated.multiply(sweep, -1);

    const labelText = (c: string) => (
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={FONT_CAP}
        style={[styles.label, ff, { color: c, fontSize }]}
      >
        {label}
      </Text>
    );

    return (
      <Animated.View
        {...cnProps(className)}
        accessible
        accessibilityRole="button"
        accessibilityLabel={phase === 'done' ? confirmedLabel : label}
        accessibilityHint={labels.confirmHint}
        accessibilityState={{ disabled: !!disabled, busy: phase === 'working' }}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={e =>
          e.nativeEvent.actionName === 'activate' && !disabled && confirm()
        }
        onLayout={(e: LayoutChangeEvent) => setTrackW(e.nativeEvent.layout.width)}
        style={[
          styles.track,
          {
            height: H,
            borderRadius: R,
            backgroundColor: trackBg,
            opacity: disabled ? 0.5 : 1,
            transform: [{ translateX: shake }],
          },
          !gradient &&
            !compact && {
              borderWidth: StyleSheet.hairlineWidth * 2,
              borderColor: alpha(tint, outline ? 0.5 : 0.18),
            },
          style,
        ]}
      >
        {/* Two-tone gradient track with a soft top sheen. */}
        {gradient && trackW > 0 ? (
          <Svg pointerEvents="none" width={trackW} height={H} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id={gid + 'bg'} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={tint} />
                <Stop offset="1" stopColor={tint2} />
              </LinearGradient>
              <LinearGradient id={gid + 'sh'} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0.24} />
                <Stop offset="0.5" stopColor="#ffffff" stopOpacity={0.04} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0.08} />
              </LinearGradient>
            </Defs>
            <Rect width={trackW} height={H} fill={`url(#${gid}bg)`} />
            <Rect width={trackW} height={H} fill={`url(#${gid}sh)`} />
          </Svg>
        ) : null}

        {/* Destination: a faint target that brightens and grows as the thumb approaches. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.hint,
            {
              top: PAD,
              right: PAD,
              width: THUMB,
              height: THUMB,
              opacity: Animated.multiply(
                progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.22, 0.4, 1] }),
                notDone
              ),
              transform: [
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.12] }) },
              ],
            },
          ]}
        >
          <Svg width={ICON} height={ICON} viewBox="0 0 24 24" fill="none">
            <Circle
              cx={12}
              cy={12}
              r={10}
              stroke={hintColor}
              strokeOpacity={0.6}
              strokeWidth={1.6}
              strokeDasharray="3 3.3"
            />
            <Path
              d={CHECK}
              stroke={hintColor}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>

        {/* Shimmering label: a muted copy, with bright copies seen through moving windows. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.labelWrap,
            {
              paddingHorizontal: THUMB + PAD,
              opacity: labelOpacity,
              transform: [{ translateX: labelShift }],
            },
          ]}
        >
          <View onLayout={e => setLabelW(e.nativeEvent.layout.width)}>
            {labelText(labelColor)}
            {[
              { w: windowW, o: 0.35 },
              { w: windowW * 0.55, o: 0.75 },
            ].map((win, i) => (
              <Animated.View
                key={i}
                style={[
                  styles.window,
                  {
                    width: win.w,
                    opacity: win.o,
                    transform: [{ translateX: sweep }, { translateX: (windowW - win.w) / 2 }],
                  },
                ]}
              >
                <Animated.View
                  style={[
                    styles.windowText,
                    {
                      width: Math.max(labelW, 1),
                      transform: [{ translateX: counter }, { translateX: -(windowW - win.w) / 2 }],
                    },
                  ]}
                >
                  {labelText(shineColor)}
                </Animated.View>
              </Animated.View>
            ))}
          </View>
        </Animated.View>

        {/* Trail: a full-width pill whose right edge follows the thumb, fading in towards it. */}
        {trackW > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.fill,
              {
                width: trackW,
                left: -trackW + THUMB + PAD * 2,
                borderRadius: R,
                opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
                transform: [{ translateX: pos }],
              },
            ]}
          >
            <Svg width={trackW} height={H}>
              <Defs>
                <LinearGradient id={gid + 'tr'} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={trailTail} stopOpacity={0} />
                  <Stop offset="0.6" stopColor={trailTail} stopOpacity={gradient ? 0.06 : 0.12} />
                  <Stop offset="1" stopColor={trailHead} stopOpacity={gradient ? 0.32 : 0.42} />
                </LinearGradient>
              </Defs>
              <Rect width={trackW} height={H} fill={`url(#${gid}tr)`} />
            </Svg>
          </Animated.View>
        ) : null}

        {/* Completed overlay. */}
        <Animated.View
          pointerEvents="none"
          style={[styles.cover, { borderRadius: R, opacity: done }]}
        >
          {gradient || outline ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: gradient ? alpha('#000000', 0.08) : alpha(tint, 0.14) },
              ]}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
          )}
          <Animated.Text
            numberOfLines={1}
            maxFontSizeMultiplier={FONT_CAP}
            style={[
              styles.label,
              ff,
              {
                fontSize,
                color: outline ? tint : onTint,
                marginRight: THUMB,
                transform: [
                  { translateY: done.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
                ],
              },
            ]}
          >
            {confirmedLabel}
          </Animated.Text>
        </Animated.View>

        {/* Error flash. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.cover,
            {
              borderRadius: R,
              backgroundColor: colors.danger,
              opacity: Animated.multiply(flash, 0.88),
            },
          ]}
        />

        <Animated.View
          {...pan}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={[
            styles.thumbSlot,
            { top: PAD, left: PAD, width: THUMB, height: THUMB, transform: [{ translateX: pos }] },
          ]}
        >
          {/* Halo that swells as you drag. */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.halo,
              {
                borderRadius: THUMB / 2,
                backgroundColor: glowColor,
                opacity: Animated.multiply(progress, notDone),
                transform: [
                  { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.28] }) },
                ],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.thumb,
              {
                width: THUMB,
                height: THUMB,
                borderRadius: THUMB / 2,
                backgroundColor: thumbBg,
                // A tinted glow as boxShadow, so it looks the same on iOS and Android.
                boxShadow: outline
                  ? undefined
                  : `0px 4px 16px ${alpha(gradient ? '#000000' : tint, 0.3)}`,
                transform: [{ scale: grab }],
              },
              outline
                ? { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: alpha(tint, 0.55) }
                : null,
            ]}
          >
            {!outline ? (
              // Solid thumb with a faint sheen: white on top for the solid looks, a whisper of the tint under the white gradient thumb.
              <Svg width={THUMB} height={THUMB} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id={gid + 'ts'} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#ffffff" stopOpacity={gradient ? 0 : 0.12} />
                    <Stop offset="0.55" stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset="1" stopColor={tint} stopOpacity={gradient ? 0.1 : 0} />
                  </LinearGradient>
                </Defs>
                <Circle cx={THUMB / 2} cy={THUMB / 2} r={THUMB / 2} fill={`url(#${gid}ts)`} />
              </Svg>
            ) : null}
            <Animated.View
              style={[
                styles.center,
                {
                  opacity: phase === 'idle' ? 1 : 0,
                  transform: [
                    {
                      translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }),
                    },
                  ],
                },
              ]}
            >
              {icon ?? (
                <Chevrons color={thumbFg} size={ICON} wave={reduceMotion ? null : shimmer} />
              )}
            </Animated.View>
            {phase === 'working' ? (
              <Animated.View
                style={[
                  styles.center,
                  {
                    transform: [
                      {
                        rotate: spin.interpolate({
                          inputRange: [0, 1],
                          outputRange: ['0deg', '360deg'],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <Svg width={ICON} height={ICON} viewBox="0 0 24 24">
                  <Circle
                    cx={12}
                    cy={12}
                    r={9}
                    stroke={alpha(thumbFg, 0.25)}
                    strokeWidth={2.5}
                    fill="none"
                  />
                  <Circle
                    cx={12}
                    cy={12}
                    r={9}
                    stroke={thumbFg}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeDasharray="16 60"
                    fill="none"
                  />
                </Svg>
              </Animated.View>
            ) : null}
            {phase === 'error' ? (
              <View style={styles.center}>
                <Svg width={ICON} height={ICON} viewBox="0 0 24 24" fill="none">
                  <Path d={CROSS} stroke={thumbFg} strokeWidth={2.6} strokeLinecap="round" />
                </Svg>
              </View>
            ) : null}
            <View style={[styles.center, { opacity: phase === 'done' ? 1 : 0 }]}>
              <Svg width={compact ? 20 : 26} height={compact ? 20 : 26} viewBox="0 0 24 24">
                <AnimatedPath
                  d={CHECK}
                  stroke={thumbFg}
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                  strokeDasharray={CHECK_LEN}
                  strokeDashoffset={
                    draw.interpolate({
                      inputRange: [0, 1],
                      outputRange: [CHECK_LEN, 0],
                      extrapolate: 'clamp',
                    }) as unknown as number
                  }
                />
              </Svg>
            </View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    );
  }
);

/** Three chevrons with a highlight that travels left → right, synced to the label shimmer. */
function Chevrons({
  color,
  size,
  wave,
}: {
  color: string;
  size: number;
  wave: Animated.Value | null;
}) {
  return (
    <View style={{ width: size, height: size }}>
      {[0, 1, 2].map(i => {
        const peak = 0.35 + i * 0.2;
        return (
          <Animated.View
            key={i}
            style={[
              styles.center,
              {
                opacity: wave
                  ? wave.interpolate({
                      inputRange: [0, peak - 0.2, peak, peak + 0.2, 1],
                      outputRange: [0.4, 0.4, 1, 0.4, 0.4],
                    })
                  : 0.4 + i * 0.3,
                transform: [{ translateX: (i - 1) * size * 0.26 }],
              },
            ]}
          >
            <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
              <Path
                d="M10 6.5l5.5 5.5-5.5 5.5"
                stroke={color}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** A second tone for `variant="gradient"`: hue rotated (~28°, warm hues the other way), lightness nudged while keeping the same readable text colour. */
function companion(hex: string) {
  const hsl = toHsl(hex);
  if (!hsl) return hex;
  const [h, s, l] = hsl;
  const fg = readableOn(hex);
  // Warm yellows/oranges rotate towards red; everything else towards the next cooler hue.
  const shift = h >= 15 && h < 75 ? -20 : 28;
  for (const d of [0.08, 0.04, 0, -0.05, -0.1]) {
    const c = fromHsl(
      (h + shift + 360) % 360,
      Math.min(1, s * 1.05),
      Math.max(0.05, Math.min(0.95, l + d))
    );
    if (readableOn(c) === fg) return c;
  }
  return hex;
}

function toHsl(hex: string): [number, number, number] | null {
  const full = hex.length === 4 ? '#' + [...hex.slice(1)].map(c => c + c).join('') : hex;
  if (!/^#[0-9a-fA-F]{6}/.test(full)) return null;
  const n = parseInt(full.slice(1, 7), 16);
  const [r, g, b] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function fromHsl(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return (
    '#' +
    [r, g, b]
      .map(v =>
        Math.round((v + m) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

const styles = StyleSheet.create({
  track: { alignSelf: 'stretch', overflow: 'hidden', justifyContent: 'center' },
  hint: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  labelWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontWeight: '400',
    letterSpacing: 0.1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  window: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  windowText: { position: 'absolute', top: 0, left: 0 },
  fill: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  cover: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbSlot: { position: 'absolute' },
  halo: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  thumb: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
