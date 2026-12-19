import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useLayoutEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Appearance, AppState, Platform, StyleSheet } from 'react-native';
import { darkTheme, theme, useAppTheme, type AppTheme } from '../styles/theme';
import { useAppearance } from '../store/appearanceStore';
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

void SplashScreen.preventAutoHideAsync().catch(() => {});

function navigationTheme({ dark, colors }: AppTheme) {
  const base = dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.surfaceContainerLowest,
      text: colors.text,
      primary: colors.primaryText,
      border: colors.outlineVariant,
      notification: colors.error,
    },
  };
}

const lightNavigation = navigationTheme(theme);
const darkNavigation = navigationTheme(darkTheme);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default function RootLayout() {
  const ready = useAppearance(state => state.ready);
  const { dark, colors } = useAppTheme();

  useEffect(() => {
    void useAppearance.getState().hydrate();
  }, []);

  useLayoutEffect(() => {
    if (ready && Platform.OS !== 'web') Appearance.setColorScheme(dark ? 'dark' : 'light');
  }, [ready, dark]);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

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

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <MerkiKitProvider>
        <ThemeProvider value={dark ? darkNavigation : lightNavigation}>
          <StatusBar style={dark ? 'light' : 'dark'} />
          <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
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
        </ThemeProvider>
      </MerkiKitProvider>
    </GestureHandlerRootView>
  );
}
