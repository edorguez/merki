import { Tabs, useRouter } from 'expo-router';
import { theme } from '../../styles/theme';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { useSession } from '../../lib/auth-client';
import { SPLASH_LOGO } from '../../constants/images';
import { useEffect } from 'react';
import { TabsNavigation } from '../../components/shared/TabsNavigation';

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
    gap: 24,
  },
  loadingLogo: {
    width: 140,
    height: 140,
  },
});

export default function TabsLayout() {
  const { data: session, isPending } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isPending && !session) {
      router.replace('/(onboarding)/step-1');
    }
  }, [isPending, session, router]);

  if (isPending || !session) {
    return (
      <View style={styles.loadingContainer}>
        <Image source={SPLASH_LOGO} style={styles.loadingLogo} contentFit="contain" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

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
