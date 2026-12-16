import { useCallback, useMemo } from 'react';
import { View, Text, FlatList, RefreshControl, type ListRenderItem } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCartHistory } from '@/hooks/useCartHistory';

import { createHistoryStyles } from '../../styles/historyStyles';
import { HeroSection } from '../../components/history/HeroSection';
import { HistoryCard } from '../../components/history/HistoryCard';
import { theme } from '../../styles/theme';
import { useAuth } from '../../store/authStore';
import type { ApiCartResponse } from '../../types';
import { EmptyCartsState } from '../../components/shared/EmptyCartsState';
import { FadeIn } from '../../components/shared/FadeIn';
import { MERKI_LOGO } from '../../constants/images';
import { AdBanner } from '../../components/ads/AdBanner';

const styles = createHistoryStyles(theme);
const keyExtractor = (item: ApiCartResponse) => item.id;
const listContentStyle = [styles.scrollContent, { paddingBottom: 140 }];

export default function HistoryTab() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const { carts, loading, failed, isOffline, refresh } = useCartHistory(
    isAuthLoading ? undefined : user?.id || user?.userId
  );

  const handleCartPress = useCallback(
    (cartId: string) => {
      router.push({ pathname: '/(cart)/[id]', params: { id: cartId } });
    },
    [router]
  );

  const renderCart: ListRenderItem<ApiCartResponse> = useCallback(
    ({ item: cart, index }) => {
      return (
        <FadeIn delay={index < 6 ? index * 40 : 0} distance={12}>
          <HistoryCard cart={cart} variant="history" onPress={handleCartPress} />
        </FadeIn>
      );
    },
    [handleCartPress]
  );

  const listHeader = useMemo(
    () => (
      <View style={styles.historyList}>
        <FadeIn>
          <HeroSection
            title="Historial de compras"
            subtitle="Revisa tus gastos pasados y optimiza tu presupuesto."
          />
        </FadeIn>

        <AdBanner screen="history" />

        {isOffline && (
          <Text
            style={{ fontSize: 10, color: theme.colors.ash, textAlign: 'center', marginBottom: 8 }}
          >
            Datos locales sin conexión
          </Text>
        )}
      </View>
    ),
    [isOffline]
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Image source={MERKI_LOGO} style={styles.headerLogo} contentFit="contain" />
      </View>
      <FlatList
        data={carts}
        renderItem={renderCart}
        keyExtractor={keyExtractor}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <EmptyCartsState
            loading={loading || isAuthLoading}
            failed={failed}
            isOffline={isOffline}
            onRetry={refresh}
            onGoHome={() => router.navigate('/(tabs)')}
          />
        }
        contentContainerStyle={listContentStyle}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={loading && carts.length > 0} onRefresh={refresh} />
        }
      />
    </View>
  );
}
