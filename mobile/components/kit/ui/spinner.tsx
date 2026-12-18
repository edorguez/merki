// ExpoKit Spinner, limited to Merki's ring variant and shared motion preference.
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { alpha, useKit } from '@/lib/kit';
import { usePrefersReducedMotion } from '@/hooks/animations';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const TAIL = 7;

/** Looping value 0 → 1. Each spinner part interpolates it. */
function useLoop(duration: number, easing: (t: number) => number, native: boolean, running = true) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    v.setValue(0);
    if (!running) return;
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration,
        easing,
        // Web has no native driver, and Animated.loop then plays a native-driver timing only once.
        useNativeDriver: native && Platform.OS !== 'web',
      })
    );
    loop.start();
    return () => loop.stop();
  }, [v, duration, easing, native, running]);
  return v;
}

const linear = Easing.linear;
const sine = Easing.inOut(Easing.sin);

/**
 * Pre-samples an eased piecewise curve (each segment eased like `interpolate({ easing })`) so it can
 * run on the native driver, which doesn't support `easing` on interpolations.
 */
function eased(points: number[], values: number[], ease: (t: number) => number, steps = 12) {
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  const p = (i: number) => points[i] ?? 0;
  const v = (i: number) => values[i] ?? 0;
  for (let i = 0; i < points.length - 1; i++) {
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      inputRange.push(p(i) + (p(i + 1) - p(i)) * t);
      outputRange.push(v(i) + (v(i + 1) - v(i)) * ease(t));
    }
  }
  inputRange.push(p(points.length - 1));
  outputRange.push(v(values.length - 1));
  return { inputRange, outputRange };
}

interface SpinnerProps {
  size: number;
  color?: string;
  track?: boolean;
  label?: string;
}

export function Spinner({ size, color, track = false, label }: SpinnerProps) {
  const { colors, labels } = useKit();
  const reduce = usePrefersReducedMotion();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? labels.loading}
      accessibilityState={{ busy: true }}
    >
      <Ring size={size} color={color ?? colors.accent} track={track} reduce={reduce} />
    </View>
  );
}

interface BodyProps {
  size: number;
  color: string;
  track: boolean;
  reduce: boolean;
}

function Ring({ size, color, track, reduce }: BodyProps) {
  const stroke = Math.max(2, size / 9);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Native: a steady spin plus an eased surge on a nested view. JS: the arc length breathing on the SVG.
  const spin = useLoop(1100, linear, true, !reduce);
  const lunge = useLoop(1500, linear, true, !reduce);
  const breath = useLoop(1500, linear, false, !reduce);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  // The head races ahead while the arc grows, then eases while the tail catches up.
  const surge = eased([0, 0.5, 1], [0, 290, 360], sine);
  const rotateSurge = lunge.interpolate({
    inputRange: surge.inputRange,
    outputRange: surge.outputRange.map(d => `${d}deg`),
  });
  // Arc length breathes 14% → 62% → 14% of the circle.
  const min = c * 0.14;
  const max = c * 0.62;
  const steady = c * 0.36;

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: rotateSurge }] }]}>
        {/* Mirrored so the dash grows backwards from a fixed head at the path start. */}
        <View style={styles.mirror}>
          <Svg width={size} height={size}>
            {track ? (
              <Circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                stroke={alpha(color, 0.14)}
                strokeWidth={stroke}
                fill="none"
              />
            ) : null}
            {Array.from({ length: TAIL }, (_, k) => {
              // k = 0 is the full tail (faintest layer), k = TAIL - 1 the solid head.
              const part = (TAIL - k) / TAIL;
              const headLayer = k === TAIL - 1;
              const longest = max * part;
              const offset = reduce
                ? longest - steady * part
                : breath.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [longest - min * part, 0, longest - min * part],
                    easing: sine,
                  });
              return (
                <AnimatedCircle
                  key={k}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={color}
                  strokeOpacity={headLayer ? 1 : 0.2}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={`${longest} ${c * 2}`}
                  strokeDashoffset={offset}
                  fill="none"
                />
              );
            })}
          </Svg>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  mirror: { transform: [{ scaleX: -1 }] },
});
