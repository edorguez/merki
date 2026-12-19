import { Image, type ImageProps } from 'expo-image';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useFloat, useScaleIn } from '../../hooks/animations';
import { theme, useAppTheme } from '../../styles/theme';
import wavingImage from '../../assets/onboarding/merki.png';
import { Sparkle } from './Sparkle';

// Match the checkout mascot, measuring only the handles through the feet.
const ART_WIDTH = 4096;
const MASCOT_HEIGHT = 1826 / ART_WIDTH;
const MASCOT_CENTER = 0.49;

export const WAVING_MERKI = {
  image: wavingImage,
  bounds: { handles: 21, feet: 4057, height: 4096 },
};

export const SHORT_SCREEN_HEIGHT = 600;

export function useHeroLayout() {
  const { height, width, fontScale } = useWindowDimensions();
  const compact = height <= 660;
  const baseSize = Math.min(width - theme.spacing.xxl, height * (compact ? 0.34 : 0.39), 320);
  const size = baseSize / Math.min(1.5, Math.max(1, fontScale));

  return { size, compact, short: height <= SHORT_SCREEN_HEIGHT };
}

export interface IllustratedHeroProps {
  image: ImageProps['source'];
  /** Vertical coordinates and full image height in source pixels. */
  bounds: { handles: number; feet: number; height: number };
  size: number;
  active?: boolean;
  compactBackdrop?: boolean;
}

export function IllustratedHero({
  image,
  bounds,
  size,
  active = true,
  compactBackdrop = false,
}: IllustratedHeroProps) {
  const { handles, feet, height } = bounds;
  const wide = height < ART_WIDTH;
  const scale = (size * MASCOT_HEIGHT) / (feet - handles);
  // The backdrop occupies 90% of the frame. Only shrink the frame, never the mascot.
  const frame = compactBackdrop ? (size * MASCOT_HEIGHT * 1.44) / 0.9 : size;
  const artwork = {
    width: ART_WIDTH * scale,
    height: height * scale,
    top: frame * MASCOT_CENTER - ((handles + feet) / 2) * scale,
  };
  const backdrop = useScaleIn({ from: 0.84 });
  const entrance = useScaleIn({ delay: 50, from: 0.84 });
  const float = useFloat({ enabled: active, distance: 7, duration: 2000 });

  const { colors } = useAppTheme();
  return (
    <View
      style={[styles.hero, { width: frame, height: frame }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Animated.View
        style={[styles.backdrop, { backgroundColor: colors.artworkBackdrop }, backdrop]}
      >
        <View style={[styles.shadow, compactBackdrop && styles.compactShadow]} />
      </Animated.View>
      <Animated.View style={[artwork, entrance]}>
        <Animated.View style={[styles.fill, float]}>
          <Image
            source={image}
            style={styles.fill}
            contentFit="contain"
            accessibilityIgnoresInvertColors
          />
        </Animated.View>
      </Animated.View>
      <Sparkle
        size={frame * (compactBackdrop ? 0.12 : 0.1)}
        delay={360}
        position={
          compactBackdrop
            ? { top: '25%', left: '1%' }
            : wide
              ? { top: '7%', left: '75%' }
              : { top: '13%', left: '1%' }
        }
      />
      <Sparkle
        size={frame * 0.05}
        delay={440}
        position={
          compactBackdrop
            ? { top: '19%', left: '13%' }
            : wide
              ? { top: '16%', left: '84%' }
              : { top: '7%', left: '10%' }
        }
      />
      <Sparkle
        size={frame * 0.07}
        delay={500}
        color={theme.colors.primary}
        position={wide ? { top: '81%', left: '19%' } : { top: '72%', left: '87%' }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center' },
  backdrop: {
    position: 'absolute',
    top: '5%',
    width: '90%',
    height: '90%',
    alignItems: 'center',
    borderRadius: theme.borderRadius.full,
  },
  shadow: {
    position: 'absolute',
    top: '72%',
    width: '58%',
    height: '6%',
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.onPrimaryContainer,
    opacity: 0.08,
  },
  compactShadow: { top: '82%' },
  fill: { flex: 1 },
});
