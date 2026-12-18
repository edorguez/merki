import { typography } from '@/styles/typography';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { cnProps, motion, readableOn, useKit, usePanResponder } from '@/lib/kit';

// Controls stop growing at iOS's largest standard text size (xxxL ≈ 1.35×) so they keep their shape;
// content text scales all the way.
const FONT_CAP = 1.35;

export interface SwipeAction {
  label: string;
  /** Background colour of the action. */
  color: string;
  icon?: React.ReactNode;
  onPress?: () => void;
  /** Collapse the row before calling onPress (delete / archive). */
  destructive?: boolean;
}

export type SwipeSide = 'left' | 'right';

export interface SwipeableRowProps {
  children: React.ReactNode;
  /** Revealed when swiping right. The first one sits at the edge and is the full-swipe action. */
  leftActions?: SwipeAction[];
  /** Revealed when swiping left. The last one sits at the edge and is the full-swipe action. */
  rightActions?: SwipeAction[];
  /** Width of each action when the row rests open (default 76). */
  actionWidth?: number;
  /** Swiping past half the row triggers the edge action (default true). */
  fullSwipe?: boolean;
  /** Close the row after an action is pressed (default true). */
  closeOnActionPress?: boolean;
  disabled?: boolean;
  onOpen?: (side: SwipeSide) => void;
  onClose?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Style of the sliding foreground (defaults to the theme background). */
  contentStyle?: StyleProp<ViewStyle>;
  /** Tailwind classes on the root (NativeWind / Uniwind). */
  className?: string | undefined;
}

/**
 * List row that reveals actions as you drag it sideways. Actions fan out and grow with the swipe,
 * a full swipe fires the edge action (destructive ones collapse the row), and it springs back.
 * Built on PanResponder, so it also works with a mouse on the web.
 */
export function SwipeableRow({
  children,
  leftActions = [],
  rightActions = [],
  actionWidth = 76,
  fullSwipe = true,
  closeOnActionPress = true,
  disabled,
  onOpen,
  onClose,
  style,
  className,
  contentStyle,
}: SwipeableRowProps) {
  const { colors, font, labels } = useKit();
  const ff = font.family ? { fontFamily: font.family } : null;
  const reduce = useReduceMotion();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [openSide, setOpenSide] = useState<SwipeSide | null>(null);
  const [collapsing, setCollapsing] = useState(false);

  // tx / full → transforms (native driver). collapse → height, fade → opacity (JS driver, on the outer wrapper).
  const [tx] = useState(() => new Animated.Value(0));
  const [full] = useState(() => new Animated.Value(0));
  const [collapse] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));

  const live = useRef({ offset: 0, x: 0, armed: false });
  const latest = {
    leftActions,
    rightActions,
    actionWidth,
    fullSwipe,
    closeOnActionPress,
    disabled,
    w: size.w,
    onOpen,
    onClose,
    reduce,
  };
  const props = useRef(latest);
  useLayoutEffect(() => {
    props.current = latest;
  });

  const springTo = (x: number, velocity = 0) => {
    live.current.offset = x;
    // Reduce Motion: a short glide instead of the spring (the drag itself still follows the finger).
    if (props.current.reduce) {
      Animated.timing(tx, {
        toValue: x,
        duration: 150,
        easing: Easing.bezier(0.32, 0.72, 0, 1),
        useNativeDriver: true,
      }).start();
    } else {
      Animated.spring(tx, {
        toValue: x,
        velocity,
        useNativeDriver: true,
        ...motion.snappy,
        overshootClamping: x === 0,
      }).start();
    }
    const side: SwipeSide | null = x > 0 ? 'left' : x < 0 ? 'right' : null;
    setOpenSide(side);
    if (side) props.current.onOpen?.(side);
    else props.current.onClose?.();
  };

  const setArmed = (armed: boolean) => {
    if (armed === live.current.armed) return;
    live.current.armed = armed;
    if (props.current.reduce) full.setValue(armed ? 1 : 0);
    else
      Animated.spring(full, {
        toValue: armed ? 1 : 0,
        useNativeDriver: true,
        ...motion.snappy,
      }).start();
  };

  const run = (action: SwipeAction, side: SwipeSide, fromSwipe: boolean) => {
    const { w, leftActions: L, rightActions: R } = props.current;
    if (action.destructive) {
      // Only the edge action stretches across; any other slides away with its neighbours.
      setArmed(action === (side === 'right' ? R[R.length - 1] : L[0]));
      // Reduce Motion: the row fades out where it is, then closes the gap at once.
      if (props.current.reduce) {
        Animated.timing(fade, { toValue: 0, duration: 150, useNativeDriver: false }).start(() => {
          setCollapsing(true);
          collapse.setValue(1);
          action.onPress?.();
        });
        return;
      }
      Animated.timing(tx, {
        toValue: side === 'right' ? -w : w,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setCollapsing(true);
        Animated.timing(collapse, {
          toValue: 1,
          duration: 220,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }).start(() => action.onPress?.());
      });
      return;
    }
    action.onPress?.();
    if (fromSwipe || props.current.closeOnActionPress) {
      setArmed(false);
      springTo(0);
    }
  };

  const pan = usePanResponder({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      !props.current.disabled && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
    onPanResponderGrant: () => {
      tx.stopAnimation(v => {
        live.current.offset = v;
        live.current.x = v;
      });
    },
    onPanResponderMove: (_, g) => {
      const {
        leftActions: L,
        rightActions: R,
        actionWidth: W,
        fullSwipe: canFull,
        w,
      } = props.current;
      let x = live.current.offset + g.dx;
      const maxL = L.length * W;
      const maxR = R.length * W;
      // Rubber-band where there is nothing to reveal, and past the actions when full swipe is off.
      if (x > 0 && !L.length) x = x * 0.12;
      else if (x < 0 && !R.length) x = x * 0.12;
      else if (!canFull && x > maxL) x = maxL + (x - maxL) * 0.25;
      else if (!canFull && x < -maxR) x = -maxR + (x + maxR) * 0.25;
      live.current.x = x;
      tx.setValue(x);
      const reach = Math.max(w * 0.5, Math.max(maxL, maxR) + 40);
      setArmed(canFull && ((x > reach && L.length > 0) || (x < -reach && R.length > 0)));
    },
    onPanResponderRelease: (_, g) => {
      const { leftActions: L, rightActions: R, actionWidth: W } = props.current;
      const x = live.current.x;
      if (live.current.armed) {
        // Armed only on a side that has actions, so the edge action exists.
        const edge = x > 0 ? L[0] : R[R.length - 1];
        if (edge) run(edge, x > 0 ? 'left' : 'right', true);
        return;
      }
      const maxL = L.length * W;
      const maxR = R.length * W;
      if (x > 0 && L.length && (x > maxL / 2 || g.vx > 0.5) && g.vx > -0.3) springTo(maxL, g.vx);
      else if (x < 0 && R.length && (-x > maxR / 2 || g.vx < -0.5) && g.vx < 0.3)
        springTo(-maxR, g.vx);
      else springTo(0, g.vx);
    },
    onPanResponderTerminate: () => springTo(0),
    onPanResponderTerminationRequest: () => false,
  });

  const onLayout = (e: LayoutChangeEvent) => {
    if (collapsing) return;
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
  };

  const w = size.w || 1;
  const renderSide = (actions: SwipeAction[], side: SwipeSide) => {
    const n = actions.length;
    const list = actions.map((a, i) => {
      const primary = side === 'right' ? i === n - 1 : i === 0;
      // Each action is a full-width slab whose leading edge sits at its share of the revealed width.
      const base =
        side === 'right'
          ? tx.interpolate({
              inputRange: [-w, 0],
              outputRange: [(w * i) / n, w],
              extrapolate: 'clamp',
            })
          : tx.interpolate({
              inputRange: [0, w],
              outputRange: [-w, (w * (i + 1)) / n - w],
              extrapolate: 'clamp',
            });
      // On a full swipe the edge action stretches to fill the whole revealed area.
      const grow =
        side === 'right'
          ? tx.interpolate({
              inputRange: [-w, 0],
              outputRange: [(-w * (n - 1)) / n, 0],
              extrapolate: 'clamp',
            })
          : tx.interpolate({
              inputRange: [0, w],
              outputRange: [0, (w * (n - 1)) / n],
              extrapolate: 'clamp',
            });
      const translateX =
        primary && n > 1 ? Animated.add(base, Animated.multiply(full, grow)) : base;
      // Keep the label centred in its slice once the slice is wider than an action.
      const span = n * actionWidth;
      const centre =
        side === 'right'
          ? tx.interpolate({
              inputRange: [-w, -span, 0],
              outputRange: [Math.max(0, (w / n - actionWidth) / 2), 0, 0],
              extrapolate: 'clamp',
            })
          : tx.interpolate({
              inputRange: [0, span, w],
              outputRange: [0, 0, -Math.max(0, (w / n - actionWidth) / 2)],
              extrapolate: 'clamp',
            });
      // Labels grow in as their slice opens.
      const reveal =
        side === 'right'
          ? tx.interpolate({
              inputRange: [-span, -span * 0.25, 0],
              outputRange: [1, 0.4, 0.4],
              extrapolate: 'clamp',
            })
          : tx.interpolate({
              inputRange: [0, span * 0.25, span],
              outputRange: [0.4, 0.4, 1],
              extrapolate: 'clamp',
            });
      const fg = readableOn(a.color);
      return (
        <Animated.View
          key={a.label}
          style={[styles.slab, { width: w, backgroundColor: a.color, transform: [{ translateX }] }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={a.label}
            onPress={() => run(a, side, false)}
            style={[styles.slabPress, side === 'right' ? styles.alignStart : styles.alignEnd]}
          >
            <Animated.View
              style={[
                styles.action,
                {
                  width: actionWidth,
                  transform: [
                    {
                      translateX:
                        primary && n > 1
                          ? Animated.multiply(centre, Animated.subtract(1, full))
                          : centre,
                    },
                    { scale: reveal },
                  ],
                  opacity: reveal,
                },
              ]}
            >
              {a.icon}
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={FONT_CAP}
                style={[styles.label, ff, { color: fg }]}
              >
                {a.label}
              </Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
      );
    });
    // The edge action is drawn on top.
    return side === 'left' ? list.reverse() : list;
  };

  return (
    <Animated.View
      {...cnProps(className)}
      onLayout={onLayout}
      style={[
        styles.root,
        { opacity: fade },
        collapsing && {
          height: collapse.interpolate({ inputRange: [0, 1], outputRange: [size.h, 0] }),
        },
        style,
      ]}
    >
      {size.w ? (
        <>
          {renderSide(leftActions, 'left')}
          {renderSide(rightActions, 'right')}
        </>
      ) : null}
      <Animated.View
        {...pan}
        accessibilityActions={[...leftActions, ...rightActions].map(a => ({
          name: a.label,
          label: a.label,
        }))}
        onAccessibilityAction={e => {
          const name = e.nativeEvent.actionName;
          const l = leftActions.find(a => a.label === name);
          const r = rightActions.find(a => a.label === name);
          if (l) run(l, 'left', true);
          else if (r) run(r, 'right', true);
        }}
        style={[
          { backgroundColor: colors.background, transform: [{ translateX: tx }] },
          Platform.OS === 'web' && ({ userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle),
          contentStyle,
        ]}
      >
        {children}
        {openSide ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.closeActions}
            style={StyleSheet.absoluteFill}
            onPress={() => springTo(0)}
          />
        ) : null}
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
  root: { overflow: 'hidden' },
  slab: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  slabPress: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  alignStart: { justifyContent: 'flex-start' },
  alignEnd: { justifyContent: 'flex-end' },
  action: { alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  label: { ...typography.action, includeFontPadding: false, textAlignVertical: 'center' },
});
