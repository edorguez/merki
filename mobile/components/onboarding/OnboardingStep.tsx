import { useIsFocused } from '@react-navigation/native';
import { ScrollView, StyleSheet } from 'react-native';
import { theme } from '../../styles/theme';
import { IllustratedHero, useHeroLayout, type IllustratedHeroProps } from './IllustratedHero';
import { StepCopy, type StepCopyProps } from './StepCopy';

type OnboardingStepProps = StepCopyProps & Pick<IllustratedHeroProps, 'image' | 'bounds'>;

export function OnboardingStep({ image, bounds, ...copy }: OnboardingStepProps) {
  const focused = useIsFocused();
  const { size, compact, short } = useHeroLayout();

  return (
    <ScrollView
      contentContainerStyle={[styles.body, compact && styles.compact, short && styles.short]}
      alwaysBounceVertical={false}
    >
      <IllustratedHero image={image} bounds={bounds} size={size} active={focused} />
      <StepCopy {...copy} compact={short} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
    gap: theme.spacing.xl,
  },
  short: { gap: theme.spacing.xs, paddingVertical: 0, paddingHorizontal: theme.spacing.md },
  compact: { gap: theme.spacing.md, paddingVertical: theme.spacing.sm },
});
