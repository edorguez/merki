import { TopAppBar } from '@/components/shared/TopAppBar';
import { useBackOrReplace } from '@/hooks/useBackOrReplace';
import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppTheme } from '../../styles/theme';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { useFloatingInputProps } from '@/styles/inputs';
import { Button } from '../../components/Button';
import { requestPasswordReset } from '../../lib/auth-client';
import { showToast } from '../../lib/toast';
import { MaterialIcons } from '@expo/vector-icons';
import * as Network from 'expo-network';

export default function ForgotPasswordScreen() {
  const floatingInputProps = useFloatingInputProps();

  const router = useRouter();
  const goBack = useBackOrReplace('/(onboarding)/login');
  const theme = useAppTheme();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (!email.trim()) {
      showToast.error('Ingresa tu correo electrónico');
      return;
    }

    setIsLoading(true);
    try {
      const networkState = await Network.getNetworkStateAsync();
      if (!networkState.isConnected) {
        showToast.error('Se necesita conexión a internet para enviar el enlace');
        return;
      }
      const result = await requestPasswordReset({
        email: email.trim(),
        redirectTo: 'merki://reset-password',
      });
      if (result.error) {
        showToast.error('No pudimos enviar el enlace. Inténtalo de nuevo.');
        return;
      }
      setSent(true);
    } catch (err) {
      showToast.fromError(err, 'Error al enviar el enlace');
    } finally {
      setIsLoading(false);
    }
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scroll: {
      flexGrow: 1,
      paddingVertical: theme.spacing.md,
    },
    content: {
      paddingHorizontal: theme.spacing.lg,
      width: '100%',
      maxWidth: 400,
      alignSelf: 'center',
      gap: theme.spacing.lg,
    },
    header: {
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    title: { ...theme.typography.screen, color: theme.colors.text },
    subtitle: { ...theme.typography.body, color: theme.colors.textSecondary, textAlign: 'center' },
    form: {
      gap: theme.spacing.md,
    },
    success: {
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing.lg,
    },
    successIcon: {
      color: theme.colors.meadowGreen,
    },
    successText: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    footer: {
      alignItems: 'center',
      paddingVertical: theme.spacing.lg,
    },
    footerText: { ...theme.typography.body, color: theme.colors.textSecondary },
    link: { ...theme.typography.action, color: theme.colors.secondaryText },
  });

  return (
    <View style={styles.container}>
      <TopAppBar onBackPress={goBack} />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="always"
      >
        <View style={styles.content}>
          <View style={styles.header}>
            <MaterialIcons name="lock-reset" size={48} color={theme.colors.midnight} />
            <Text style={styles.title}>¿Olvidaste tu contraseña?</Text>
            <Text style={styles.subtitle}>
              Te enviaremos un enlace a tu correo para restablecerla
            </Text>
          </View>

          {sent ? (
            <View style={styles.success}>
              <MaterialIcons name="mark-email-read" size={40} color={styles.successIcon.color} />
              <Text style={styles.successText}>
                Si el correo existe en nuestro sistema, recibirás un enlace para restablecer tu
                contraseña.
              </Text>
            </View>
          ) : (
            <View style={styles.form}>
              <FloatingInput
                {...floatingInputProps}
                left={
                  <MaterialIcons name="mail-outline" size={20} color={theme.colors.textSecondary} />
                }
                label="Correo electrónico"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                editable={!isLoading}
              />

              <Button
                title="Enviar enlace"
                onPress={handleSend}
                size="lg"
                fullWidth
                isLoading={isLoading}
                disabled={isLoading}
                leadingIcon={<MaterialIcons name="mail" size={20} color={theme.colors.onPrimary} />}
              />
            </View>
          )}

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              ¿Recordaste tu contraseña?{' '}
              <Text style={styles.link} onPress={() => router.replace('/(onboarding)/login')}>
                Inicia sesión
              </Text>
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
