import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';
import { Check, Clock3 } from 'lucide-react-native';
import wavingImage from '@/assets/onboarding/merki.png';
import { Button } from '@/components/Button';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { useFadeSlideIn, useScaleIn } from '@/hooks/animations';
import { createStyleSheet } from '@/styles/createStyleSheet';
import { theme, useAppTheme } from '@/styles/theme';

interface ResultScreenProps {
  variant: 'success' | 'pending';
  title: string;
  description: string;
  children?: ReactNode;
  actionLabel?: string;
  onAction: () => void;
}

const { spacing, sizes, iconSize } = theme;
const mascotSize = sizes.productIcon * 2;
const backdropSize = mascotSize + spacing.sm;

function ResultArtwork({ variant }: Pick<ResultScreenProps, 'variant'>) {
  const appTheme = useAppTheme();
  const styles = getStyles(appTheme);
  const { colors } = appTheme;
  const success = variant === 'success';
  const StatusIcon = success ? Check : Clock3;
  const mascot = useScaleIn({ delay: 100, from: success ? 0.65 : 0.9 });
  const badge = useScaleIn({ delay: 300, from: success ? 0 : 0.8 });

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.artwork,
        { backgroundColor: success ? colors.primaryContainer : colors.secondaryContainer },
        mascot,
      ]}
    >
      <Image source={wavingImage} contentFit="contain" style={styles.mascot} />
      <Animated.View
        style={[
          styles.badge,
          { backgroundColor: success ? colors.primary : colors.secondary },
          badge,
        ]}
      >
        <StatusIcon
          size={iconSize.xl}
          color={success ? colors.onPrimary : colors.onSecondary}
          strokeWidth={success ? 3 : 2}
        />
      </Animated.View>
    </Animated.View>
  );
}

export function ResultScreen({
  variant,
  title,
  description,
  children,
  actionLabel = 'Ir al inicio',
  onAction,
}: ResultScreenProps) {
  const styles = getStyles(useAppTheme());
  const message = useFadeSlideIn({ delay: 220, distance: spacing.sm, duration: 300 });
  const details = useFadeSlideIn({ delay: 340, distance: spacing.md, duration: 320 });

  return (
    <View style={styles.container}>
      <TopAppBar logo />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ResultArtwork variant={variant} />
        <Animated.View style={[styles.message, message]}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text style={styles.description}>{description}</Text>
        </Animated.View>
        {children != null && <Animated.View style={details}>{children}</Animated.View>}
      </ScrollView>
      <View style={styles.footer}>
        <Button title={actionLabel} onPress={onAction} size="lg" fullWidth />
      </View>
    </View>
  );
}

const getStyles = createStyleSheet(({ colors, typography, borderRadius }) => ({
  container: { flex: 1, backgroundColor: colors.background },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xl,
    gap: spacing.lg,
  },
  artwork: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    width: backdropSize,
    height: backdropSize,
    borderRadius: borderRadius.full,
  },
  mascot: { width: mascotSize, height: mascotSize },
  badge: {
    position: 'absolute',
    bottom: 0,
    right: -spacing.xxs,
    width: iconSize.xxxl,
    height: iconSize.xxxl,
    borderRadius: borderRadius.full,
    borderColor: colors.background,
    borderWidth: spacing.xxs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: { gap: spacing.xs, paddingHorizontal: spacing.md },
  title: { ...typography.display, color: colors.pepper, textAlign: 'center' },
  description: { ...typography.body, color: colors.onSurface, textAlign: 'center' },
  footer: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
}));
