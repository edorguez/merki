import { typography } from '@/styles/typography';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { cnProps, useKit } from '@/lib/kit';

export type NumberTickerSize = 'sm' | 'md' | 'lg' | 'xl';

export interface NumberTickerProps {
  value: number;
  formattedValue?: string;
  /** Digits after the decimal point (default 0). */
  decimals?: number | undefined;
  prefix?: string | undefined;
  suffix?: string | undefined;
  /** Thousands separator, or `false` for none (default ','). */
  separator?: string | false | undefined;
  /** 'thousands' groups in threes (1,234,567); 'indian' uses lakh / crore (12,34,567). Default 'thousands'. */
  grouping?: 'thousands' | 'indian' | undefined;
  decimalSeparator?: string | undefined;
  /** Use a preset size or an explicit font size. */
  size?: NumberTickerSize | number | undefined;
  fontWeight?: TextStyle['fontWeight'] | undefined;
  color?: string | undefined;
  /** Briefly tint green when the value goes up and red when it goes down (default true). */
  flash?: boolean | undefined;
  /** Roll up from zero on mount (default true). */
  animateOnMount?: boolean | undefined;
  /** Delay between columns, right to left, in ms (default 35). */
  stagger?: number | undefined;
  style?: StyleProp<ViewStyle> | undefined;
  textStyle?: StyleProp<TextStyle> | undefined;
  /** Tailwind classes on the root (NativeWind / Uniwind). */
  className?: string | undefined;
}

// Controls stop growing at iOS's largest standard text size (xxxL ≈ 1.35×) so they keep their shape;
// content text scales all the way.
const FONT_CAP = 1.35;

const SIZES = {
  sm: typography.body,
  md: typography.title,
  lg: typography.screen,
  xl: typography.display,
};
// Three bands of 0–9 so a digit can always roll the right way (up when the number grows).
const STRIP = Array.from({ length: 30 }, (_, i) => i % 10);
const SPRING = { damping: 25, stiffness: 140, mass: 1 };

function format(
  value: number,
  decimals: number,
  sep: string | false,
  dec: string,
  indian: boolean
) {
  const fixed = Math.abs(value).toFixed(decimals);
  const [int = '', frac] = fixed.split('.');
  const grouped = !sep
    ? int
    : indian
      ? int.replace(/(\d)(?=(\d\d)+\d$)/g, `$1${sep}`)
      : int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return (value < 0 && Number(fixed) !== 0 ? '-' : '') + grouped + (frac ? dec + frac : '');
}

/**
 * Animated number where every digit rolls like an odometer — up when the value grows, down
 * when it shrinks — with a colour flash, separators, decimals, prefix and suffix.
 */
export function NumberTicker({
  value,
  formattedValue,
  decimals = 0,
  prefix,
  suffix,
  separator = ',',
  grouping = 'thousands',
  decimalSeparator = '.',
  size = 'md',
  fontWeight,
  color,
  flash = true,
  animateOnMount = true,
  stagger = 35,
  style,
  className,
  textStyle,
}: NumberTickerProps) {
  const { colors, font } = useKit();
  const reduce = useReduceMotion();
  const preset =
    typeof size === 'number'
      ? { ...typography.body, fontSize: size, lineHeight: Math.round(size * 1.3) }
      : SIZES[size];
  const lineHeight = StyleSheet.flatten(textStyle)?.lineHeight ?? preset.lineHeight;
  // The text scales its font and line height with the user's text size (up to FONT_CAP), but a
  // layout height doesn't — so the digit window and roll step use the same scaled line height.
  const { fontScale } = useWindowDimensions();
  const box = lineHeight * Math.min(fontScale, FONT_CAP);
  const base = color ?? colors.foreground;

  const text =
    formattedValue ?? format(value, decimals, separator, decimalSeparator, grouping === 'indian');
  const chars = text.split('');
  // Roll direction from the last value shown; digits that appear after the first change roll in from zero.
  const [last, setLast] = useState(value);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [changed, setChanged] = useState(false);
  if (value !== last) {
    setDirection(value > last ? 1 : -1);
    setLast(value);
    setChanged(true);
  }
  const prev = useRef(value);

  // Colour flash runs on the JS driver, on the Text nodes (the rolling strips use the native driver).
  const [tint] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (flash && value !== prev.current) {
      tint.setValue(value > prev.current ? 1 : -1);
      Animated.timing(tint, {
        toValue: 0,
        duration: 900,
        delay: 250,
        useNativeDriver: false,
      }).start();
    }
    prev.current = value;
  }, [value, flash, tint]);

  const colorAnim = flash
    ? tint.interpolate({
        inputRange: [-1, 0, 1],
        outputRange: [colors.danger, base, colors.success],
      })
    : base;

  const glyph: StyleProp<TextStyle> = [
    styles.glyph,
    { ...preset, fontWeight: fontWeight ?? preset.fontWeight, fontFamily: font.family },
    textStyle,
    { lineHeight, height: box },
  ];

  return (
    <View
      {...cnProps(className)}
      accessible
      // Web exposes the odometer as one labeled graphic instead of reading every hidden digit.
      accessibilityRole={Platform.OS === 'web' ? 'image' : 'text'}
      accessibilityLabel={`${prefix ?? ''}${text}${suffix ?? ''}`}
      style={[styles.row, { height: box }, style]}
    >
      {prefix ? (
        <Animated.Text maxFontSizeMultiplier={FONT_CAP} style={[glyph, { color: colorAnim }]}>
          {prefix}
        </Animated.Text>
      ) : null}
      {chars.map((c, i) => {
        // Key from the right so the units column stays the units column as the number grows.
        const key = chars.length - i;
        return /\d/.test(c) ? (
          <Digit
            key={key}
            digit={Number(c)}
            direction={direction}
            height={box}
            delay={(chars.length - 1 - i) * stagger}
            fromZero={changed || animateOnMount}
            style={glyph}
            color={colorAnim}
            reduce={reduce}
          />
        ) : (
          <Animated.Text
            key={key + c}
            maxFontSizeMultiplier={FONT_CAP}
            style={[glyph, { color: colorAnim }]}
          >
            {c}
          </Animated.Text>
        );
      })}
      {suffix ? (
        <Animated.Text maxFontSizeMultiplier={FONT_CAP} style={[glyph, { color: colorAnim }]}>
          {suffix}
        </Animated.Text>
      ) : null}
    </View>
  );
}

interface DigitProps {
  digit: number;
  direction: 1 | -1;
  height: number;
  delay: number;
  fromZero: boolean;
  style: StyleProp<TextStyle>;
  color: Animated.AnimatedInterpolation<string> | string;
  reduce: boolean;
}

function Digit({ digit, direction, height, delay, fromZero, style, color, reduce }: DigitProps) {
  // Position on the 30-row strip; we live in the middle band (10–19) between animations.
  const start = 10 + (fromZero ? 0 : digit);
  const target = useRef(start);
  const [pos] = useState(() => new Animated.Value(start));
  const [enter] = useState(() => new Animated.Value(fromZero ? 0 : 1));

  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [enter]);

  // Which strip row an animation is currently rolling to (null = idle), and where the strip
  // last came to rest (null while moving or after an interrupted roll).
  const rolling = useRef<number | null>(null);
  const settled = useRef<number | null>(start);

  useEffect(() => {
    // Reduce Motion: no rolling — the digit shows its final value at once.
    if (reduce) {
      pos.stopAnimation();
      rolling.current = null;
      target.current = 10 + digit;
      settled.current = 10 + digit;
      pos.setValue(10 + digit);
      return;
    }
    const cur = target.current;
    const from = ((cur % 10) + 10) % 10;
    const changed = from !== digit;
    const next = !changed
      ? cur
      : direction > 0
        ? cur + ((digit - from + 10) % 10)
        : cur - ((from - digit + 10) % 10);
    target.current = next;
    // Re-renders with the same digit must not restart a roll in flight (it would never finish),
    // but a roll that was stopped early (remount, Fast Refresh) is picked up again.
    if (rolling.current === next) return;
    if (!changed && settled.current === next) return;
    rolling.current = next;
    settled.current = null;
    Animated.spring(pos, {
      toValue: next,
      delay: changed ? delay : 0,
      useNativeDriver: true,
      ...SPRING,
    }).start(({ finished }) => {
      if (rolling.current === next) rolling.current = null;
      if (finished && target.current === next) {
        // Jump back to the middle band showing the same digit — invisible, keeps room to roll.
        target.current = 10 + digit;
        settled.current = 10 + digit;
        pos.setValue(10 + digit);
      }
    });
  }, [digit, direction, delay, pos, reduce]);

  return (
    <Animated.View style={{ height, overflow: 'hidden', opacity: enter }}>
      <Animated.View
        style={{
          transform: [
            { translateY: pos.interpolate({ inputRange: [0, 1], outputRange: [0, -height] }) },
          ],
        }}
      >
        {STRIP.map((d, i) => (
          <Animated.Text key={i} maxFontSizeMultiplier={FONT_CAP} style={[style, { color }]}>
            {d}
          </Animated.Text>
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(r => alive && setReduce(r))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    alignSelf: 'flex-start',
    overflow: 'hidden',
  },
  glyph: {
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    textAlign: 'center',
  },
});
