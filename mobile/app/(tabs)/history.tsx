import { AppRefreshControl } from '@/components/shared/AppRefreshControl';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useCallback, useMemo } from 'react';
import { View, Text, FlatList, type ListRenderItem } from 'react-native';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { useRouter } from 'expo-router';
import { useCartHistory } from '@/hooks/useCartHistory';

import { createHistoryStyles } from '../../styles/historyStyles';
import { HeroSection } from '../../components/history/HeroSection';
import { HistoryCard } from '../../components/history/HistoryCard';
import { useAppTheme } from '../../styles/theme';
import { useAuth } from '../../store/authStore';
import type { ApiCartResponse } from '../../types';
import { EmptyCartsState } from '../../components/shared/EmptyCartsState';
import { FadeIn } from '../../components/shared/FadeIn';
import { AdBanner } from '../../components/ads/AdBanner';

const keyExtractor = (item: ApiCartResponse) => item.id;

export default function HistoryTab() {
  const theme = useAppTheme();
  const styles = createHistoryStyles(theme);

  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const accountId = isAuthLoading ? undefined : user?.id || user?.userId;
  const { carts, loading, failed, isOffline, refresh } = useCartHistory(accountId);

  const pull = usePullToRefresh(refresh, accountId);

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
            style={{
              ...theme.typography.caption,
              color: theme.colors.ash,
              textAlign: 'center',
              marginBottom: 8,
            }}
          >
            Datos locales sin conexión
          </Text>
        )}
      </View>
    ),
    [isOffline, styles, theme]
  );

  return (
    <View style={styles.container}>
      <TopAppBar logo />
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
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<AppRefreshControl {...pull} />}
      />
    </View>
  );
}
