import React, { useEffect, useId, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';

import { cnProps, alpha, motion, readableOn, useKit } from '@/lib/kit';

export type FabPosition = 'bottom-right' | 'bottom-left' | 'bottom-center';
export type FabVariant = 'accent' | 'gradient' | 'tonal' | 'primary' | 'secondary';
export type FabSize = 'sm' | 'md' | 'lg';
export type FabLayout = 'list' | 'arc';
/** An icon node, or a function that receives the foreground colour that reads on the button. */
export type FabIcon = React.ReactNode | ((state: { color: string }) => React.ReactNode);

export interface FabAction {
  /** Shown in a chip beside the mini button (also the accessibility label). */
  label: string;
  icon: FabIcon;
  onPress?: () => void;
  /** Background of the mini button (default: popover). The icon colour contrasts automatically. */
  color?: string;
}

export interface FabProps {
  /** Speed-dial actions, listed bottom → top (arc: first → last around the button). Without actions the FAB just calls `onPress`. */
  actions?: FabAction[];
  onPress?: () => void;
  /** Main icon (default: a plus that rotates into ×). Pass a function to have it recoloured when open. */
  icon?: FabIcon;
  /** Text for the extended FAB (icon + label pill). */
  label?: string;
  /** Show the label next to the icon; set to false (e.g. on scroll) and it collapses to a circle. */
  extended?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  position?: FabPosition;
  variant?: FabVariant;
  size?: FabSize;
  /** Speed-dial layout: a labelled column, or mini buttons fanned out on an arc. */
  layout?: FabLayout;
  /** Main button colour for `accent`, `gradient` and `tonal` (default: theme accent). */
  color?: string;
  /** Dim everything behind the open speed dial; tapping it closes. */
  backdrop?: boolean;
  /** Looping attention ring, e.g. for an empty-state call to action. */
  pulse?: boolean;
  /** Distance from the container edges. */
  offset?: number;
  /** Rotate the icon 45° when open (turns a plus into ×). */
  rotate?: boolean;
  haptics?: boolean;
  accessibilityLabel?: string;
  /** Style for the positioned FAB stack. */
  style?: StyleProp<ViewStyle>;
  /** Tailwind classes on the root (NativeWind / Uniwind). */
  className?: string | undefined;
}

// Controls stop growing at iOS's largest standard text size (xxxL ≈ 1.35×) so they keep their shape;
// content text scales all the way.
const FONT_CAP = 1.35;

const SIZES: Record<
  FabSize,
  { main: number; mini: number; icon: number; font: number; pad: number }
> = {
  sm: { main: 40, mini: 36, icon: 20, font: 14, pad: 16 },
  md: { main: 56, mini: 42, icon: 24, font: 15, pad: 20 },
  lg: { main: 64, mini: 46, icon: 28, font: 16, pad: 22 },
};

/**
 * Floating action button. Fills its (relatively positioned) parent: the button sits in a
 * corner as a solid accent fill with a same-colour glow; tapping it fans out a staggered speed dial
 * (a labelled list or an arc) over a dimmed backdrop while the button turns neutral and the
 * plus rotates into ×. With `label` it becomes an extended FAB that collapses to an icon.
 */
export function Fab({
  actions,
  onPress,
  icon,
  label,
  extended = true,
  open,
  defaultOpen = false,
  onOpenChange,
  position = 'bottom-right',
  variant = 'accent',
  size = 'md',
  layout = 'list',
  color,
  backdrop = true,
  pulse = false,
  offset = 20,
  rotate = true,
  haptics = true,
  accessibilityLabel,
  style,
  className,
}: FabProps) {
  const { colors, radius, dark, font, labels } = useKit();
  const ff = font.family ? { fontFamily: font.family } : null;
  const gid = 'fab' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = SIZES[size];
  const tint = color ?? colors.accent;

  // Resting look per variant; `from` → `to` is the gradient (equal stops = flat). Only `gradient` is two-tone.
  const looks: Record<FabVariant, { from: string; to: string; fg: string; glow: number }> = {
    accent: {
      from: tint,
      to: tint,
      fg: color ? readableOn(tint) : colors.accentForeground,
      glow: dark ? 0.5 : 0.4,
    },
    gradient: {
      from: shift(tint, 22, 6),
      to: shift(tint, -10, -6),
      fg: readableOn(mix(shift(tint, 22, 6), shift(tint, -10, -6), 0.5)),
      glow: dark ? 0.55 : 0.45,
    },
    tonal: {
      from: mix(colors.background, tint, dark ? 0.24 : 0.16),
      to: mix(colors.background, tint, dark ? 0.24 : 0.16),
      // On-container tone: deep in light mode, pale in dark, so any tint stays legible.
      fg: shift(tint, 0, 0, dark ? [0.74, 0.92] : [0.1, 0.34]),
      glow: 0.12,
    },
    primary: { from: colors.primary, to: colors.primary, fg: colors.primaryForeground, glow: 0.28 },
    secondary: { from: colors.popover, to: colors.popover, fg: colors.foreground, glow: 0.14 },
  };
  const look = looks[variant];
  const flat = look.from === look.to;
  const glowColor = variant === 'secondary' || variant === 'tonal' ? colors.foreground : look.to;
  const recolorable = icon === undefined || typeof icon === 'function';
  // Open look: a neutral surface when the icon can follow it, else a deeper shade of the button.
  const openLook: { bg: string; fg: string } | null =
    variant === 'secondary'
      ? null
      : variant === 'tonal'
        ? recolorable
          ? { bg: tint, fg: readableOn(tint) }
          : null
        : recolorable
          ? { bg: colors.popover, fg: colors.foreground }
          : { bg: shift(look.to, 0, -10), fg: look.fg };

  const hasDial = !!actions?.length;
  const arc = layout === 'arc';

  const [inner, setInner] = useState(defaultOpen);
  const isOpen = hasDial && (open ?? inner);
  const showLabel = !!label && extended && !isOpen;

  // Native: open progress, per-item stagger, press scale, label opacity, pulse ring.
  const [openV] = useState(() => new Animated.Value(isOpen ? 1 : 0));
  const [press] = useState(() => new Animated.Value(1));
  const [labelOp] = useState(() => new Animated.Value(showLabel ? 1 : 0));
  const [ring] = useState(() => new Animated.Value(0));
  // JS: extended width lives on its own view.
  const [widthV] = useState(() => new Animated.Value(showLabel ? 1 : 0));
  const [labelW, setLabelW] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);

  const count = actions?.length ?? 0;
  // One value per action, grown (never shrunk) as actions are added; this render already uses the grown list.
  const [pool, setPool] = useState<Animated.Value[]>([]);
  let items = pool;
  if (pool.length < count) {
    items = [
      ...pool,
      ...Array.from({ length: count - pool.length }, () => new Animated.Value(isOpen ? 1 : 0)),
    ];
    setPool(items);
  }

  useEffect(() => {
    Animated.spring(openV, {
      toValue: isOpen ? 1 : 0,
      useNativeDriver: true,
      ...motion.snappy,
    }).start();
    const springs = items
      .slice(0, count)
      .map(v =>
        Animated.spring(v, { toValue: isOpen ? 1 : 0, useNativeDriver: true, ...motion.bouncy })
      );
    Animated.stagger(isOpen ? 40 : 22, isOpen ? springs : springs.reverse()).start();
  }, [isOpen, count, openV, items]);

  useEffect(() => {
    Animated.spring(widthV, {
      toValue: showLabel ? 1 : 0,
      useNativeDriver: false,
      ...motion.gentle,
    }).start();
    Animated.timing(labelOp, {
      toValue: showLabel ? 1 : 0,
      duration: showLabel ? 220 : 120,
      delay: showLabel ? 80 : 0,
      useNativeDriver: true,
    }).start();
  }, [showLabel, widthV, labelOp]);

  useEffect(() => {
    if (!pulse) return;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(r => alive && setReduceMotion(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pulse]);

  const pulsing = pulse && !isOpen && !reduceMotion;
  useEffect(() => {
    if (!pulsing) {
      ring.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 1500, useNativeDriver: true }),
        Animated.delay(400),
        Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulsing, ring]);

  const buzz = () => {
    if (haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const setOpen = (next: boolean) => {
    buzz();
    if (open === undefined) setInner(next);
    onOpenChange?.(next);
  };

  const onMain = () => {
    if (hasDial) setOpen(!isOpen);
    else {
      buzz();
      onPress?.();
    }
  };

  const side =
    position === 'bottom-left' ? 'left' : position === 'bottom-center' ? 'center' : 'right';
  // +2pt slack: text measured off-screen can round down by a pixel on web.
  const extendedW = s.main + labelW + s.pad - 4 + 2;

  // Arc geometry: a quarter circle from a corner, a half circle above bottom-center.
  const sweep = side === 'center' ? 150 : 90;
  const step = count > 1 ? sweep / (count - 1) : 0;
  const minR = s.main / 2 + s.mini / 2 + 20;
  const spacedR = count > 1 ? (s.mini + 14) / (2 * Math.sin(((step / 2) * Math.PI) / 180)) : 0;
  const center = offset + s.main / 2;
  const roomR =
    box.w && box.h
      ? Math.min(side === 'center' ? box.w / 2 : box.w - center, box.h - center) - s.mini / 2 - 8
      : Infinity;
  const R = Math.max(minR, Math.min(Math.max(minR, spacedR), roomR));
  const angleOf = (i: number) => {
    if (count === 1) return side === 'left' ? 45 : side === 'center' ? 90 : 135;
    if (side === 'center') return 165 - i * step;
    return side === 'left' ? 90 - i * step : 90 + i * step;
  };

  const renderIcon = (node: FabIcon, fg: string) =>
    typeof node === 'function' ? node({ color: fg }) : node;

  const mainIcon = (fg: string) => renderIcon(icon, fg) ?? <Plus color={fg} size={s.icon} />;
  const iconRotate = {
    transform: [
      {
        rotate: rotate
          ? openV.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '135deg'] })
          : '0deg',
      },
    ],
  };

  const mini = (a: FabAction, fire: () => void, motionStyle: object) => {
    const fg = a.color ? readableOn(a.color) : colors.foreground;
    return (
      <Animated.View style={motionStyle}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={fire}
          hitSlop={Math.max(4, (48 - s.mini) / 2)}
          style={({ pressed }) => [
            styles.mini,
            {
              width: s.mini,
              height: s.mini,
              borderRadius: s.mini / 2,
              backgroundColor: a.color ?? colors.popover,
              borderColor: a.color ? alpha(readableOn(a.color), 0.12) : colors.border,
              boxShadow: tinted(
                4,
                20,
                a.color ?? colors.foreground,
                a.color ? 0.35 : dark ? 0.4 : 0.14
              ),
              transform: [{ scale: pressed ? 0.92 : 1 }],
            },
          ]}
        >
          {renderIcon(a.icon, fg)}
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <View
      {...cnProps(className)}
      pointerEvents="box-none"
      style={styles.root}
      onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {backdrop && hasDial ? (
        <Animated.View
          pointerEvents={isOpen ? 'auto' : 'none'}
          style={[
            styles.fill,
            {
              opacity: openV.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 1],
                extrapolate: 'clamp',
              }),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.closeActions}
            onPress={() => setOpen(false)}
            style={[styles.fill, { backgroundColor: colors.overlay }]}
          />
        </Animated.View>
      ) : null}

      {hasDial && arc ? (
        <View
          pointerEvents={isOpen ? 'box-none' : 'none'}
          style={[
            styles.arcBox,
            { width: 2 * R + s.mini, height: 2 * R + s.mini, bottom: center - R - s.mini / 2 },
            side === 'right' && { right: center - R - s.mini / 2 },
            side === 'left' && { left: center - R - s.mini / 2 },
            side === 'center' && { left: (box.w || 2 * R + s.mini) / 2 - R - s.mini / 2 },
          ]}
        >
          {actions!.map((a, i) => {
            // `items` was grown to actions.length above, so every index is in range.
            const v = items[i]!;
            const rad = (angleOf(i) * Math.PI) / 180;
            const x = R * Math.cos(rad);
            const y = -R * Math.sin(rad);
            const fire = () => {
              a.onPress?.();
              setOpen(false);
            };
            return (
              <React.Fragment key={a.label}>
                {mini(a, fire, {
                  position: 'absolute',
                  left: R + x,
                  top: R + y,
                  opacity: v.interpolate({
                    inputRange: [0, 0.5],
                    outputRange: [0, 1],
                    extrapolate: 'clamp',
                  }),
                  transform: [
                    { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-x, 0] }) },
                    { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-y, 0] }) },
                    { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                    {
                      rotate: v.interpolate({
                        inputRange: [0, 1],
                        outputRange: [side === 'left' ? '90deg' : '-90deg', '0deg'],
                      }),
                    },
                  ],
                })}
              </React.Fragment>
            );
          })}
        </View>
      ) : null}

      <View
        pointerEvents="box-none"
        style={[
          styles.stack,
          { bottom: offset },
          side === 'right' && { right: offset, alignItems: 'flex-end' },
          side === 'left' && { left: offset, alignItems: 'flex-start' },
          side === 'center' && { left: 0, right: 0, alignItems: 'center' },
          style,
        ]}
      >
        {hasDial && !arc ? (
          <View
            pointerEvents={isOpen ? 'box-none' : 'none'}
            style={[
              styles.dial,
              side === 'center' ? styles.dialCenter : { marginHorizontal: (s.main - s.mini) / 2 },
              { alignItems: side === 'left' ? 'flex-start' : 'flex-end' },
            ]}
          >
            {actions!
              .map((a, i) => {
                const v = items[i]!;
                const fromY = 14 + i * 8;
                const fire = () => {
                  a.onPress?.();
                  setOpen(false);
                };
                const chip = (
                  <Animated.View
                    style={{
                      opacity: v.interpolate({
                        inputRange: [0.2, 0.8],
                        outputRange: [0, 1],
                        extrapolate: 'clamp',
                      }),
                      transform: [
                        {
                          translateX: v.interpolate({
                            inputRange: [0, 1],
                            outputRange: [side === 'left' ? -12 : 12, 0],
                          }),
                        },
                        {
                          translateY: v.interpolate({
                            inputRange: [0, 1],
                            outputRange: [fromY, 0],
                          }),
                        },
                      ],
                    }}
                  >
                    <Pressable
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      onPress={fire}
                      style={({ pressed }) => [
                        styles.chip,
                        {
                          borderRadius: radius.capsule(30),
                          backgroundColor: pressed ? colors.muted : colors.popover,
                          borderColor: colors.border,
                          boxShadow: tinted(4, 24, colors.foreground, dark ? 0.4 : 0.1),
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        maxFontSizeMultiplier={FONT_CAP}
                        style={[styles.chipText, ff, { color: colors.foreground }]}
                      >
                        {a.label}
                      </Text>
                    </Pressable>
                  </Animated.View>
                );
                const button = mini(a, fire, {
                  opacity: v.interpolate({
                    inputRange: [0, 0.6],
                    outputRange: [0, 1],
                    extrapolate: 'clamp',
                  }),
                  transform: [
                    { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [fromY, 0] }) },
                    { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
                  ],
                });
                return side === 'center' ? (
                  <View key={a.label} pointerEvents="box-none" style={styles.rowCenter}>
                    <View pointerEvents="box-none" style={styles.half}>
                      {chip}
                    </View>
                    {button}
                    <View style={styles.halfSpacer} />
                  </View>
                ) : (
                  <View
                    key={a.label}
                    pointerEvents="box-none"
                    style={[styles.row, side === 'left' && styles.rowReverse]}
                  >
                    {chip}
                    {button}
                  </View>
                );
              })
              .reverse()}
          </View>
        ) : null}

        <Animated.View style={{ transform: [{ scale: press }] }}>
          {pulse ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.fill,
                {
                  borderRadius: s.main / 2,
                  borderWidth: 2,
                  borderColor: variant === 'primary' ? colors.primary : tint,
                  backgroundColor: alpha(variant === 'primary' ? colors.primary : tint, 0.18),
                  opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                  transform: [
                    { scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) },
                  ],
                },
              ]}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              accessibilityLabel ??
              label ??
              (hasDial ? (isOpen ? labels.closeActions : labels.openActions) : labels.action)
            }
            accessibilityState={hasDial ? { expanded: isOpen } : undefined}
            hitSlop={Math.max(0, (44 - s.main) / 2)}
            onPress={onMain}
            onPressIn={() =>
              Animated.spring(press, {
                toValue: 0.92,
                useNativeDriver: true,
                ...motion.bouncy,
              }).start()
            }
            onPressOut={() =>
              Animated.spring(press, {
                toValue: 1,
                useNativeDriver: true,
                ...motion.bouncy,
              }).start()
            }
          >
            {/* JS-driven width; everything native-driven lives on child views. */}
            <Animated.View
              style={[
                styles.main,
                {
                  height: s.main,
                  borderRadius: s.main / 2,
                  backgroundColor: look.to,
                  boxShadow: tinted(
                    8,
                    32,
                    isOpen && openLook ? colors.foreground : glowColor,
                    isOpen && openLook ? (dark ? 0.5 : 0.18) : look.glow
                  ),
                  width:
                    label && labelW > 0
                      ? widthV.interpolate({ inputRange: [0, 1], outputRange: [s.main, extendedW] })
                      : s.main,
                },
              ]}
            >
              <View style={[styles.clip, { borderRadius: s.main / 2 }]}>
                {variant === 'secondary' || variant === 'tonal' ? null : (
                  <Svg
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                    width="100%"
                    height="100%"
                  >
                    <Defs>
                      {flat ? null : (
                        <LinearGradient id={gid + 'f'} x1="0" y1="0" x2="1" y2="1">
                          <Stop offset="0" stopColor={look.from} />
                          <Stop offset="1" stopColor={look.to} />
                        </LinearGradient>
                      )}
                      <LinearGradient id={gid + 's'} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#ffffff" stopOpacity={dark ? 0.08 : 0.12} />
                        <Stop offset="0.5" stopColor="#ffffff" stopOpacity={0.02} />
                        <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    {flat ? null : (
                      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gid}f)`} />
                    )}
                    <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gid}s)`} />
                  </Svg>
                )}
                {openLook ? (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.fill,
                      {
                        borderRadius: s.main / 2,
                        backgroundColor: openLook.bg,
                        borderWidth: StyleSheet.hairlineWidth * 2,
                        borderColor: openLook.bg === colors.popover ? colors.border : openLook.bg,
                        opacity: openV.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, 1],
                          extrapolate: 'clamp',
                        }),
                      },
                    ]}
                  />
                ) : null}
                <View
                  style={[styles.content, { width: label ? Math.max(extendedW, s.main) : s.main }]}
                >
                  <View
                    style={{
                      width: s.main,
                      height: s.main,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Animated.View
                      style={[
                        iconRotate,
                        openLook && recolorable && openLook.fg !== look.fg
                          ? {
                              opacity: openV.interpolate({
                                inputRange: [0, 1],
                                outputRange: [1, 0],
                                extrapolate: 'clamp',
                              }),
                            }
                          : null,
                      ]}
                    >
                      {mainIcon(look.fg)}
                    </Animated.View>
                    {openLook && recolorable && openLook.fg !== look.fg ? (
                      <Animated.View
                        style={[
                          styles.iconOver,
                          iconRotate,
                          {
                            opacity: openV.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0, 1],
                              extrapolate: 'clamp',
                            }),
                          },
                        ]}
                      >
                        {mainIcon(openLook.fg)}
                      </Animated.View>
                    ) : null}
                  </View>
                  {label ? (
                    <Animated.Text
                      maxFontSizeMultiplier={FONT_CAP}
                      style={[
                        styles.label,
                        ff,
                        styles.noShrink,
                        { color: look.fg, fontSize: s.font, paddingRight: s.pad, opacity: labelOp },
                      ]}
                    >
                      {label}
                    </Animated.Text>
                  ) : null}
                </View>
              </View>
            </Animated.View>
          </Pressable>
          {label ? (
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.measureBox}
            >
              <Text
                onLayout={e => setLabelW(Math.ceil(e.nativeEvent.layout.width))}
                maxFontSizeMultiplier={FONT_CAP}
                style={[styles.label, ff, styles.measure, { fontSize: s.font }]}
              >
                {label}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      </View>
    </View>
  );
}

function Plus({ color, size }: { color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

/* Colour helpers: work on #rgb / #rrggbb, return anything else unchanged. */

/** A (coloured) boxShadow: the same on iOS, Android and web, unlike shadow* props + elevation. */
function tinted(y: number, blur: number, color: string, opacity: number) {
  const rgb = parseHex(color) ?? [0, 0, 0];
  return `0px ${y}px ${blur}px rgba(${rgb.join(',')},${opacity})`;
}

function parseHex(hex: string): [number, number, number] | null {
  if (!hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) return null;
  const full = hex.length === 4 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1);
  const n = parseInt(full, 16);
  return Number.isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number) {
  return (
    '#' +
    [r, g, b]
      .map(c =>
        Math.round(Math.max(0, Math.min(255, c)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
}

/** Rotate the hue by `dh` degrees and move lightness by `dl` points (0–100), optionally clamped to `[lo, hi]` (0–1). */
function shift(hex: string, dh: number, dl: number, [lo, hi] = [0.04, 0.96]) {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const [r, g, b] = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l0 = (max + min) / 2;
  const sat = d ? d / (1 - Math.abs(2 * l0 - 1)) : 0;
  const hue = (((h * 60 + dh) % 360) + 360) % 360;
  const l = Math.max(lo, Math.min(hi, l0 + dl / 100));
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] =
    hue < 60
      ? [c, x, 0]
      : hue < 120
        ? [x, c, 0]
        : hue < 180
          ? [0, c, x]
          : hue < 240
            ? [0, x, c]
            : hue < 300
              ? [x, 0, c]
              : [c, 0, x];
  return toHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

/** Opaque blend of `a` towards `b` by `t`. */
function mix(a: string, b: string, t: number) {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return b;
  return toHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  stack: { position: 'absolute' },
  arcBox: { position: 'absolute' },
  dial: { marginBottom: 16, gap: 14 },
  dialCenter: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowReverse: { flexDirection: 'row-reverse' },
  rowCenter: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  half: { flex: 1, alignItems: 'flex-end', paddingRight: 12 },
  halfSpacer: { flex: 1 },
  chip: {
    paddingHorizontal: 14,
    minHeight: 30,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '400',
    letterSpacing: -0.1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  mini: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  main: {},
  clip: { flex: 1, overflow: 'hidden' },
  content: { flexDirection: 'row', alignItems: 'center', height: '100%' },
  iconOver: { position: 'absolute' },
  label: {
    fontWeight: '400',
    letterSpacing: -0.1,
    marginLeft: -4,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  measureBox: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: 400,
    alignItems: 'flex-end',
    opacity: 0,
  },
  measure: { marginLeft: 0, paddingRight: 0 },
  noShrink: { flexShrink: 0 },
});
