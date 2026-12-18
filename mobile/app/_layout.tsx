import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppState, Platform, StyleSheet } from 'react-native';
import { theme } from '../styles/theme';
import { useAuth, useIsPremium } from '../store/authStore';
import { useBCV } from '../store/bcvStore';
import { syncService } from '../services/syncService';
import { useNetwork } from '../hooks/useNetwork';
import { useGuestDataMigration } from '../hooks/useGuestDataMigration';
import { LEVELPLAY_APP_KEY } from '../lib/ads';
import { areAdsReady, ensureAdsInitialized } from '../lib/levelplay';
import { MerkiKitProvider } from '../components/shared/MerkiKitProvider';
import { AppToaster } from '../components/shared/AppToaster';
import { useUnexpectedErrorToast } from '../hooks/useUnexpectedErrorToast';

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
});

export default function RootLayout() {
  useBCV();
  useGuestDataMigration();
  useUnexpectedErrorToast();
  const { user, refreshProfile } = useAuth();
  const { isPremium, isResolved } = useIsPremium();
  const { isConnected, isInternetReachable, subscribeToReconnect } = useNetwork();
  const isOnline = isConnected && isInternetReachable;
  const userId = user?.id;

  useEffect(() => {
    if (!userId || !isOnline) return;
    void syncService.syncAll(userId);
  }, [userId, isOnline]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!isResolved || isPremium) return;

    let cancelled = false;

    const attempt = () => {
      if (cancelled) return;
      ensureAdsInitialized(LEVELPLAY_APP_KEY).catch(() => {
        // Ad SDK unavailable in this environment.
      });
    };

    attempt();

    // A failed init used to disable ads for the entire app run. Retry whenever
    // the app comes back to the foreground (e.g. network was down on launch).
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && !areAdsReady()) {
        attempt();
      }
    });

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [isResolved, isPremium]);

  useEffect(() => {
    const unsub = subscribeToReconnect(() => {
      if (!userId) return;
      void refreshProfile();
      void syncService.syncAll(userId);
    });
    return unsub;
  }, [subscribeToReconnect, userId, refreshProfile]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <MerkiKitProvider>
        <StatusBar style="dark" />
        <SafeAreaView style={styles.container}>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: 'slide_from_right',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="(cart)" />
            <Stack.Screen name="(premium)" />
            <Stack.Screen name="+not-found" />
          </Stack>
        </SafeAreaView>
        <AppToaster />
      </MerkiKitProvider>
    </GestureHandlerRootView>
  );
}
