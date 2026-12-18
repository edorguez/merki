import { useBackOrReplace } from '../../hooks/useBackOrReplace';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter, useSegments, type Href } from 'expo-router';
import { theme } from '../../styles/theme';
import { NextButton } from './NextButton';
import { StepHeader } from './StepHeader';

const STEP_ROUTES = ['step-1', 'step-2', 'step-3', 'step-4'] as const;
type StepRoute = (typeof STEP_ROUTES)[number];

const NEXT_ROUTE: Record<StepRoute, Href> = {
  'step-1': '/(onboarding)/step-2',
  'step-2': '/(onboarding)/step-3',
  'step-3': '/(onboarding)/step-4',
  'step-4': '/(onboarding)/login-choice',
};

interface OnboardingChromeProps {
  children: ReactNode;
}

export function OnboardingChrome({ children }: OnboardingChromeProps) {
  const router = useRouter();
  const segments = useSegments();
  const stepIndex = STEP_ROUTES.findIndex(step => step === segments[segments.length - 1]);
  const route = STEP_ROUTES[stepIndex];
  const previous = STEP_ROUTES[Math.max(0, stepIndex - 1)];
  const goBack = useBackOrReplace(`/(onboarding)/${previous}`);

  return (
    <View style={styles.fill}>
      {route && (
        <StepHeader
          step={stepIndex + 1}
          total={STEP_ROUTES.length}
          onBack={stepIndex > 0 ? goBack : undefined}
        />
      )}
      <View style={styles.fill}>{children}</View>
      {route && (
        <View style={styles.footer}>
          <NextButton key={route} onPress={() => router.push(NEXT_ROUTE[route])} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  footer: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
  },
});
