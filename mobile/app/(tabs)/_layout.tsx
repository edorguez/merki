import { Tabs, useRouter } from 'expo-router';
import { AppLoadingScreen } from '@/components/shared/AppLoadingScreen';
import { useSession } from '../../lib/auth-client';
import { useEffect } from 'react';
import { TabsNavigation } from '../../components/shared/TabsNavigation';

export default function TabsLayout() {
  const { data: session, isPending } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isPending && !session) {
      router.replace('/(onboarding)/step-1');
    }
  }, [isPending, session, router]);

  if (isPending || !session) return <AppLoadingScreen />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
      }}
      tabBar={props => <TabsNavigation {...props} />}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'Historial',
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
        }}
      />
    </Tabs>
  );
}
