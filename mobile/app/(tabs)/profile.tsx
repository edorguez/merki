import { View, Text, ScrollView, Platform, type ViewStyle, type TextStyle } from 'react-native';
import { TopAppBar } from '@/components/shared/TopAppBar';
import Constants from 'expo-constants';
import appConfig from '@/app.json';
import { useRouter } from 'expo-router';
import { ListGroup, ListItem } from '@/components/kit/ui/list-item';
import { profileStyles } from '../../styles/profileStyles';
import { Avatar } from '../../components/profile/Avatar';
import { PremiumCard } from '../../components/profile/PremiumCard';
import { PremiumActiveCard } from '../../components/profile/PremiumActiveCard';
import { AnonymousPromptCard } from '../../components/profile/AnonymousPromptCard';
import { DeleteAccountModal } from '../../components/profile/DeleteAccountModal';
import { showToast } from '../../lib/toast';
import { FadeIn } from '../../components/shared/FadeIn';
import { useAppearance } from '@/store/appearanceStore';
import { Switch } from '@/components/kit/ui/switch';
import { useAppTheme } from '../../styles/theme';
import { useAuth, useIsPremium } from '../../store/authStore';
import { getPaymentsByUser, PENDING_STATUS_ID } from '../../services/paymentService';
import { useState } from 'react';
import { useNetwork } from '../../hooks/useNetwork';

import { AdBanner } from '../../components/ads/AdBanner';
import { launchTestSuite } from '../../lib/levelplay';

export default function ProfileTab() {
  const theme = useAppTheme();
  const setDark = useAppearance(state => state.setDark);
  const router = useRouter();
  const { user, logout, deleteAccount, refreshProfile } = useAuth();
  const { isPremium, isResolved: isPremiumResolved } = useIsPremium();
  const { isConnected, isInternetReachable } = useNetwork();
  const isOnline = isConnected && isInternetReachable;
  const styles = profileStyles(theme);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);
  const [checking, setChecking] = useState(false);
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      router.replace('/(onboarding)/step-1');
    } catch (err) {
      showToast.fromError(err, 'No se pudo cerrar sesión. Inténtalo de nuevo.');
    } finally {
      setLoggingOut(false);
    }
  };

  const openDeleteModal = () => {
    if (!isOnline) {
      showToast.error('Se necesita conexión a internet para eliminar tu cuenta');
      return;
    }
    setIsDeleteModalVisible(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteAccount();
      setIsDeleteModalVisible(false);
      router.replace('/(onboarding)/step-1');
    } catch (err) {
      showToast.error('No se pudo eliminar tu cuenta. Inténtalo de nuevo.');
      throw err;
    } finally {
      setIsDeleting(false);
    }
  };

  const handleUpgrade = async () => {
    // Premium is not part of the iOS app (no In-App Purchase).
    if (Platform.OS === 'ios') {
      return;
    }
    if (!isOnline) {
      showToast.error('Se necesita conexión a internet para gestionar tu suscripción');
      return;
    }
    if (checking) return;
    setChecking(true);
    try {
      let internalUserId = user?.userId;
      if (!internalUserId) {
        internalUserId = (await refreshProfile(true)) ?? undefined;
      }
      if (!internalUserId) {
        showToast.error('No se pudo verificar tu perfil. Inténtalo de nuevo.');
        return;
      }
      const pendingPayments = await getPaymentsByUser(internalUserId, PENDING_STATUS_ID);
      if (pendingPayments.length > 0) {
        router.push('/(premium)/payment-pending');
      } else {
        router.push('/(premium)/plans');
      }
    } catch {
      showToast.error('No se pudo verificar el estado de tus pagos. Inténtalo de nuevo.');
    } finally {
      setChecking(false);
    }
  };

  const handleCreateAccount = () => {
    router.push('/(onboarding)/login-choice');
  };

  return (
    <View style={styles.container as ViewStyle}>
      <TopAppBar logo />

      <ScrollView
        contentContainerStyle={styles.content as ViewStyle}
        showsVerticalScrollIndicator={false}
      >
        <>
          <FadeIn delay={0}>
            <View style={styles.profileHeader as ViewStyle}>
              <Avatar name={user?.name ?? undefined} uri={user?.image || undefined} />

              {!user?.isAnonymous ? (
                <Text style={styles.profileName as TextStyle}>{user?.name || 'Usuario'}</Text>
              ) : (
                <Text style={styles.profileName as TextStyle}>Usuario Anónimo</Text>
              )}

              {!user?.isAnonymous && (
                <Text style={styles.profileEmail as TextStyle}>{user?.email || ''}</Text>
              )}
            </View>
          </FadeIn>

          <FadeIn delay={120} distance={12}>
            {user?.isAnonymous ? (
              <AnonymousPromptCard onLoginPress={handleCreateAccount} />
            ) : Platform.OS === 'ios' || !isPremiumResolved ? null : isPremium ? (
              <PremiumActiveCard
                premiumUntil={user?.premiumUntil}
                loading={checking}
                onUpgradePress={handleUpgrade}
              />
            ) : (
              <PremiumCard loading={checking} onUpgradePress={handleUpgrade} />
            )}
          </FadeIn>

          <ListGroup header="Configuración">
            <ListItem
              title="Modo oscuro"
              icon="moon"
              iconVariant="tinted"
              trailing={
                <Switch
                  accessibilityLabel="Modo oscuro"
                  accent={theme.colors.primary}
                  value={theme.dark}
                  onValueChange={setDark}
                />
              }
            />
            {!user?.isAnonymous ? (
              <ListItem
                title="Cerrar Sesión"
                icon="logout"
                iconVariant="tinted"
                onPress={handleLogout}
                disabled={loggingOut || isDeleting}
              />
            ) : null}
          </ListGroup>
          {user && !user.isAnonymous ? (
            <ListGroup
              header="Zona de peligro"
              footer="Esta acción es permanente y no se puede deshacer."
              style={{ marginTop: theme.spacing.sm }}
            >
              <ListItem
                title="Eliminar cuenta"
                subtitle="Elimina tu cuenta y datos permanentemente"
                icon="trash"
                iconVariant="tinted"
                destructive
                onPress={openDeleteModal}
                disabled={loggingOut || isDeleting}
              />
            </ListGroup>
          ) : null}
          <AdBanner screen="profile" style={{ marginVertical: theme.spacing.md }} />
        </>
        <Text
          style={styles.versionText as TextStyle}
          onLongPress={
            __DEV__
              ? () => {
                  launchTestSuite().catch(() => {
                    // Test suite unavailable on this build / platform.
                  });
                }
              : undefined
          }
        >
          Merki v{Constants.expoConfig?.version || appConfig.expo.version}
        </Text>
      </ScrollView>
      <DeleteAccountModal
        isVisible={isDeleteModalVisible}
        isDeleting={isDeleting}
        onClose={() => {
          if (!isDeleting) {
            setIsDeleteModalVisible(false);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </View>
  );
}
