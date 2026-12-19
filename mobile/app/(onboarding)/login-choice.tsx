import { createStyleSheet } from '@/styles/createStyleSheet';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { useBackOrReplace } from '@/hooks/useBackOrReplace';
import { useIsFocused } from '@react-navigation/native';
import * as Network from 'expo-network';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { AccountActions } from '../../components/onboarding/AccountActions';
import {
  IllustratedHero,
  WAVING_MERKI,
  useHeroLayout,
} from '../../components/onboarding/IllustratedHero';
import { LegalLinks } from '../../components/onboarding/LegalLinks';
import { StepCopy } from '../../components/onboarding/StepCopy';
import { showToast } from '../../lib/toast';
import { signIn } from '../../lib/auth-client';
import { getWebBaseUrl } from '../../lib/env';
import { clearSessionTokenCache, waitForSessionToken } from '../../services/api';
import { useAppTheme } from '../../styles/theme';

export default function LoginChoiceScreen() {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const router = useRouter();
  const goBack = useBackOrReplace('/(onboarding)/step-4');
  const [isGuestLoading, setIsGuestLoading] = useState(false);

  const openWebPage = (path: string) => {
    Linking.openURL(`${getWebBaseUrl()}${path}`).catch(() => {
      showToast.error('No se pudo abrir el enlace');
    });
  };

  const handleGuestLogin = async () => {
    setIsGuestLoading(true);
    try {
      const networkState = await Network.getNetworkStateAsync();
      if (!networkState.isConnected) {
        showToast.error('Se necesita conexión a internet para entrar como invitado');
        return;
      }
      const result = await signIn.anonymous();
      if (result?.error) {
        showToast.error('Error al iniciar sesión como invitado');
        return;
      }
      clearSessionTokenCache();
      const hasToken = await waitForSessionToken();
      if (!hasToken) {
        showToast.error('No se pudo verificar la sesión. Inténtalo de nuevo.');
        return;
      }
      router.replace('/(tabs)');
    } catch {
      showToast.error('Error al iniciar sesión como invitado');
    } finally {
      setIsGuestLoading(false);
    }
  };

  const focused = useIsFocused();
  const { size, compact } = useHeroLayout();

  return (
    <View style={styles.screen}>
      <TopAppBar onBackPress={goBack} />
      <ScrollView
        contentContainerStyle={[styles.body, compact && styles.compact]}
        alwaysBounceVertical={false}
      >
        <View style={[styles.intro, compact && styles.tight]}>
          <IllustratedHero {...WAVING_MERKI} size={size} active={focused} compactBackdrop />
          <StepCopy
            inline
            compact={compact}
            title="¡Vamos de"
            titleAccent="compras!"
            subtitle="¿Cómo quieres entrar a Merki?"
          />
        </View>
        <AccountActions
          onLogin={() => router.push('/(onboarding)/login')}
          onRegister={() => router.push('/(onboarding)/register')}
          onGuest={handleGuestLogin}
          isGuestLoading={isGuestLoading}
        />
        <LegalLinks onOpen={openWebPage} />
      </ScrollView>
    </View>
  );
}

const getStyles = createStyleSheet(theme => ({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  body: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.lg,
    padding: theme.spacing.lg,
  },
  intro: { alignItems: 'center', gap: theme.spacing.lg },
  tight: { gap: theme.spacing.xs },
  compact: {
    gap: theme.spacing.xs,
    paddingVertical: theme.spacing.xxs,
    paddingHorizontal: theme.spacing.md,
  },
}));
