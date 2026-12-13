import { useEffect } from 'react';
import { View, ViewProps, type ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  cancelAnimation,
  Easing,
} from 'react-native-reanimated';
import { StyleSheet } from '../../styles/createStyleSheet';
import { useAppTheme } from '../../styles/theme';
import { usePrefersReducedMotion } from '../../hooks/animations';

interface ProgressBarProps extends ViewProps {
  progress: number;
  color?: string;
  backgroundColor?: string;
  height?: number;
}

const stylesheet = StyleSheet.create(theme => ({
  container: {
    backgroundColor: theme.colors.surfaceContainer,
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    width: '100%',
    borderRadius: theme.borderRadius.full,
  },
}));

export function ProgressBar({
  progress,
  color,
  backgroundColor,
  height = 8,
  style,
  ...props
}: ProgressBarProps) {
  const theme = useAppTheme();
  const styles = stylesheet(theme);
  const reduced = usePrefersReducedMotion();
  const fillColor = color || theme.colors.primary;
  const clamped = Math.min(Math.max(progress, 0), 100);
  const progressValue = useSharedValue(0);

  useEffect(() => {
    const target = clamped / 100;
    if (reduced) {
      progressValue.set(target);
      return;
    }
    progressValue.set(withTiming(target, { duration: 700, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(progressValue);
  }, [clamped, reduced, progressValue]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progressValue.get() }],
  }));

  return (
    <View
      style={[
        styles.container as ViewStyle,
        { height, ...(backgroundColor ? { backgroundColor } : null) },
        style,
      ]}
      {...props}
    >
      <Animated.View
        style={[
          styles.fill as ViewStyle,
          { backgroundColor: fillColor, transformOrigin: 'left' },
          animatedStyle,
        ]}
      />
    </View>
  );
}
