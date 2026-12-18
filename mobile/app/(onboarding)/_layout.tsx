import { usePrefersReducedMotion } from '../../hooks/animations';
import { Stack } from 'expo-router';
import { OnboardingChrome } from '../../components/onboarding/OnboardingChrome';

export default function OnboardingLayout() {
  const reduced = usePrefersReducedMotion();
  const tourOptions = reduced ? { animation: 'none' as const } : undefined;

  return (
    <OnboardingChrome>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="step-1" options={tourOptions} />
        <Stack.Screen name="step-2" options={tourOptions} />
        <Stack.Screen name="step-3" options={tourOptions} />
        <Stack.Screen name="step-4" options={tourOptions} />
        <Stack.Screen name="login-choice" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="reset-password" />
      </Stack>
    </OnboardingChrome>
  );
}
