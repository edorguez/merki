import { Redirect } from 'expo-router';
import { useSession } from '../lib/auth-client';
import { AppLoadingScreen } from '@/components/shared/AppLoadingScreen';

export default function Index() {
  const { data: session, isPending } = useSession();

  if (isPending) return <AppLoadingScreen />;

  if (session) {
    return <Redirect href="/(tabs)" />;
  }

  return <Redirect href="/(onboarding)/step-1" />;
}
