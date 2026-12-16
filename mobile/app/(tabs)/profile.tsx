import {
  View,
  Text,
  ScrollView,
  Platform,
  type ViewStyle,
  type TextStyle,
  type ImageStyle,
} from 'react-native';
import { BrandLogo } from '@/components/shared/BrandLogo';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { SettingItem } from '@/components/profile/SettingItem';
import { profileStyles } from '../../styles/profileStyles';
import { Avatar } from '../../components/profile/Avatar';
import { PremiumCard } from '../../components/profile/PremiumCard';
import { PremiumActiveCard } from '../../components/profile/PremiumActiveCard';
import { AnonymousPromptCard } from '../../components/profile/AnonymousPromptCard';
import { DeleteAccountModal } from '../../components/profile/DeleteAccountModal';
import { Toast } from '../../components/shared/Toast';
import { FadeIn } from '../../components/shared/FadeIn';
import { ListItem, ListGroup } from '@/components/kit/ui/list-item';
import { Switch } from '@/components/kit/ui/switch';
import { useAppTheme } from '../../styles/theme';
import { useAuth, useIsPremium } from '../../store/authStore';
import { getPaymentsByUser, PENDING_STATUS_ID } from '../../services/paymentService';
import { useState } from 'react';
import { useNetwork } from '../../hooks/useNetwork';

import { AdBanner } from '../../components/ads/AdBanner';
import { launchTestSuite } from '../../lib/levelplay';

// Kept ready for when dark appearance lands; light-only for now.
const SHOW_APPEARANCE_SETTING = false;

export default function ProfileTab() {
  const theme = useAppTheme();
  const router = useRouter();
  const { user, logout, deleteAccount, refreshProfile } = useAuth();
  const { isPremium, isResolved: isPremiumResolved } = useIsPremium();
  const { isConnected, isInternetReachable } = useNetwork();
  const isOnline = isConnected && isInternetReachable;
  const styles = profileStyles(theme);
  const [toast, setToast] = useState<string | null>(null);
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
      const message =
        err instanceof Error ? err.message : 'No se pudo cerrar sesión. Inténtalo de nuevo.';
      setToast(message);
    } finally {
      setLoggingOut(false);
    }
  };

  const openDeleteModal = () => {
    if (!isOnline) {
      setToast('Se necesita conexión a internet para eliminar tu cuenta');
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
    } catch {
      setIsDeleteModalVisible(false);
      setToast('No se pudo eliminar tu cuenta. Inténtalo de nuevo.');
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
      setToast('Se necesita conexión a internet para gestionar tu suscripción');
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
        setToast('No se pudo verificar tu perfil. Inténtalo de nuevo.');
        return;
      }
      const pendingPayments = await getPaymentsByUser(internalUserId, PENDING_STATUS_ID);
      if (pendingPayments.length > 0) {
        router.push('/(premium)/payment-pending');
      } else {
        router.push('/(premium)/plans');
      }
    } catch {
      setToast('No se pudo verificar el estado de tus pagos. Inténtalo de nuevo.');
    } finally {
      setChecking(false);
    }
  };

  const handleCreateAccount = () => {
    router.push('/(onboarding)/login-choice');
  };

  return (
    <View style={styles.container as ViewStyle}>
      <View style={styles.header as ViewStyle}>
        <BrandLogo style={styles.headerLogo as ImageStyle} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content as ViewStyle, { paddingBottom: 140 }]}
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

          <ListGroup>
            {SHOW_APPEARANCE_SETTING ? (
              <ListItem
                title="Modo oscuro"
                trailing={
                  <Switch value={false} onValueChange={() => {}} accessibilityLabel="Modo oscuro" />
                }
              />
            ) : null}
            {!user?.isAnonymous ? (
              <SettingItem
                title="Cerrar Sesión"
                icon="logout"
                onPress={handleLogout}
                disabled={loggingOut || isDeleting}
              />
            ) : null}
            {user && !user.isAnonymous ? (
              <SettingItem
                title="Eliminar cuenta"
                icon="delete-outline"
                onPress={openDeleteModal}
                destructive
                disabled={loggingOut || isDeleting}
              />
            ) : null}
          </ListGroup>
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
          Merki v{Constants.expoConfig?.version || '2.4.0'}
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
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </View>
  );
}
