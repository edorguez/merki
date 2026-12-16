import { Card } from '@/components/kit/ui/card';
import { AuthPassword, MIN_PASSWORD_LENGTH } from '@/components/onboarding/AuthPassword';
import { Button as KitButton } from '@/components/kit/ui/button';
import { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppTheme } from '../../styles/theme';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { floatingInputProps } from '@/styles/inputs';
import { Button } from '../../components/Button';
import { signUp } from '../../lib/auth-client';
import { clearSessionTokenCache, waitForSessionToken } from '../../services/api';
import { Toast } from '../../components/shared/Toast';
import { Icon } from '@/components/shared/Icon';
import * as Network from 'expo-network';

export default function RegisterScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const handleRegister = async () => {
    setToast(null);
    if (!name.trim()) {
      setToast('Ingresa tu nombre');
      return;
    }
    if (name.trim().length > 20) {
      setToast('El nombre debe tener máximo 20 caracteres');
      return;
    }
    if (!email.trim()) {
      setToast('Ingresa tu correo electrónico');
      return;
    }
    if (!password) {
      setToast('Ingresa una contraseña');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setToast(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
      return;
    }
    if (password !== confirmPassword) {
      setToast('Las contraseñas no coinciden');
      return;
    }

    setIsLoading(true);
    try {
      const networkState = await Network.getNetworkStateAsync();
      if (!networkState.isConnected) {
        setToast('Se necesita conexión a internet para crear la cuenta');
        return;
      }
      const result = await signUp.email({
        email: email.trim(),
        password,
        name: name.trim(),
      });
      if (result.error) {
        setToast('Error al crear la cuenta');
        return;
      }
      clearSessionTokenCache();
      const hasToken = await waitForSessionToken();
      if (!hasToken) {
        setToast('No se pudo verificar la sesión. Inténtalo de nuevo.');
        return;
      }
      router.replace('/(tabs)');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al crear la cuenta';
      setToast(message);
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
      paddingTop: theme.spacing.xxl,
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
    title: {
      fontSize: theme.typography.fontSize.xl,
      fontWeight: theme.typography.fontWeight.semibold,
      color: theme.colors.text,
      letterSpacing: theme.typography.letterSpacing.xl,
    },
    subtitle: {
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },

    footer: {
      alignItems: 'center',
      paddingVertical: theme.spacing.lg,
    },
    footerText: {
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.textSecondary,
    },
    link: {
      color: theme.colors.secondaryText,
      fontWeight: theme.typography.fontWeight.semibold,
    },
  });

  return (
    <View style={styles.container}>
      <View style={{ position: 'absolute', top: 0, left: 0, zIndex: 10 }}>
        <KitButton
          variant="ghost"
          size="icon"
          accessibilityLabel="Volver"
          onPress={() => router.back()}
        >
          <Icon name="arrow-back" size={24} color={theme.colors.text} />
        </KitButton>
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="always"
      >
        <View style={styles.content}>
          <View style={styles.header}>
            <Icon name="person-add" size={48} color={theme.colors.midnight} />
            <Text style={styles.title}>Crear Cuenta</Text>
            <Text style={styles.subtitle}>Regístrate para guardar tu historial y más</Text>
          </View>

          <Card padding={theme.spacing.md} gap={theme.spacing.md}>
            <FloatingInput
              {...floatingInputProps}
              left={
                <Icon
                  name="person-outline"
                  size={theme.spacing.md}
                  color={theme.colors.textSecondary}
                />
              }
              label="Nombre (máx. 20)"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              editable={!isLoading}
              maxLength={20}
            />

            <FloatingInput
              {...floatingInputProps}
              left={
                <Icon
                  name="mail-outline"
                  size={theme.spacing.md}
                  color={theme.colors.textSecondary}
                />
              }
              label="Correo electrónico"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              editable={!isLoading}
            />

            <AuthPassword
              label="Contraseña"
              newPassword
              value={password}
              onChangeText={setPassword}
              editable={!isLoading}
            />

            <AuthPassword
              label="Confirmar contraseña"
              confirmOf={password}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              editable={!isLoading}
            />

            <Button
              title="Crear Cuenta"
              onPress={handleRegister}
              size="lg"
              fullWidth
              isLoading={isLoading}
              disabled={isLoading}
            />
          </Card>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              ¿Ya tienes cuenta?{' '}
              <Text style={styles.link} onPress={() => router.push('/(onboarding)/login')}>
                Inicia sesión
              </Text>
            </Text>
          </View>
        </View>
      </ScrollView>
      <Toast message={toast} onDismiss={() => setToast(null)} position="top" />
    </View>
  );
}
