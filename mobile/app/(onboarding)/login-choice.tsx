import { useIsFocused } from '@react-navigation/native';
import * as Network from 'expo-network';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Button as KitButton } from '../../components/kit/ui/button';
import { AccountActions } from '../../components/onboarding/AccountActions';
import {
  IllustratedHero,
  WAVING_MERKI,
  useHeroLayout,
} from '../../components/onboarding/IllustratedHero';
import { LegalLinks } from '../../components/onboarding/LegalLinks';
import { StepCopy } from '../../components/onboarding/StepCopy';
import { Icon } from '../../components/shared/Icon';
import { Toast } from '../../components/shared/Toast';
import { signIn } from '../../lib/auth-client';
import { getWebBaseUrl } from '../../lib/env';
import { clearSessionTokenCache, waitForSessionToken } from '../../services/api';
import { theme } from '../../styles/theme';

export default function LoginChoiceScreen() {
  const router = useRouter();
  const [isGuestLoading, setIsGuestLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const openWebPage = (path: string) => {
    Linking.openURL(`${getWebBaseUrl()}${path}`).catch(() => {
      setToast('No se pudo abrir el enlace');
    });
  };

  const handleGuestLogin = async () => {
    setIsGuestLoading(true);
    try {
      const networkState = await Network.getNetworkStateAsync();
      if (!networkState.isConnected) {
        setToast('Se necesita conexión a internet para entrar como invitado');
        return;
      }
      const result = await signIn.anonymous();
      if (result?.error) {
        setToast('Error al iniciar sesión como invitado');
        return;
      }
      clearSessionTokenCache();
      const hasToken = await waitForSessionToken();
      if (!hasToken) {
        setToast('No se pudo verificar la sesión. Inténtalo de nuevo.');
        return;
      }
      router.replace('/(tabs)');
    } catch {
      setToast('Error al iniciar sesión como invitado');
    } finally {
      setIsGuestLoading(false);
    }
  };

  const focused = useIsFocused();
  const { size, compact } = useHeroLayout();

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <KitButton
          variant="ghost"
          size="icon"
          accessibilityLabel="Volver"
          onPress={() => router.back()}
        >
          <Icon name="arrow-back" size={theme.iconSize.lg} color={theme.colors.pepper} />
        </KitButton>
      </View>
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
      <Toast message={toast} onDismiss={() => setToast(null)} position="bottom" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    paddingTop: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    alignItems: 'flex-start',
  },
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
});
