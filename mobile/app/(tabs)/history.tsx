import { useState, useCallback, useMemo } from 'react';
import { View, Text, FlatList, RefreshControl, type ListRenderItem } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';

import { createHistoryStyles } from '../../styles/historyStyles';
import { HeroSection } from '../../components/history/HeroSection';
import { HistoryCard } from '../../components/history/HistoryCard';
import { theme } from '../../styles/theme';
import { useAuth } from '../../store/authStore';
import { getCarts } from '../../services/historyService';
import { getCartIcon, getCartColorKey } from '../../utils/iconUtils';
import { formatDate } from '../../utils/dateUtils';
import { formatAmount, formatUsd } from '../../utils/currency';
import type { ApiCartResponse } from '../../types';
import { EmptyCartsState } from '../../components/shared/EmptyCartsState';
import { FadeIn } from '../../components/shared/FadeIn';
import { Skeleton } from '../../components/shared/Skeleton';
import { MaterialIcons } from '@expo/vector-icons';
import { MERKI_LOGO } from '../../constants/images';
import { AdBanner } from '../../components/ads/AdBanner';

const styles = createHistoryStyles(theme);
const keyExtractor = (item: ApiCartResponse) => item.id;
const separatorStyle = { height: theme.spacing.md };
const ItemSeparator = () => <View style={separatorStyle} />;
const listContentStyle = [styles.scrollContent, { paddingBottom: 140 }];

function calcBudgetUsage(cart: ApiCartResponse): { usage: number; exceeded: boolean } {
  if (!cart.hasBudget) {
    return { usage: 0, exceeded: false };
  }
  const budgetBs = cart.budgetBs ?? 0;
  const budgetUsd = cart.budgetUsd ?? 0;
  if (budgetBs > 0 && cart.totalEstimatedBs !== null) {
    const raw = Math.round((cart.totalEstimatedBs / budgetBs) * 100);
    return { usage: Math.min(raw, 100), exceeded: raw > 100 };
  }
  if (budgetUsd > 0 && cart.totalEstimatedUsd !== null) {
    const raw = Math.round((cart.totalEstimatedUsd / budgetUsd) * 100);
    return { usage: Math.min(raw, 100), exceeded: raw > 100 };
  }
  return { usage: 0, exceeded: false };
}

function getStatus(isActive: boolean): string {
  return isActive ? 'Activo' : 'Completado';
}

export default function HistoryTab() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [carts, setCarts] = useState<ApiCartResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineData, setIsOfflineData] = useState(false);

  const fetchCarts = useCallback(async () => {
    if (!user?.id && !user?.userId) {
      setIsLoading(false);
      return;
    }
    try {
      setError(null);
      const { carts: data, isOffline } = await getCarts(user?.id || user?.userId);
      setCarts(data);
      setIsOfflineData(isOffline);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar el historial');
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, user?.userId]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthLoading) return;
      fetchCarts();
    }, [isAuthLoading, fetchCarts])
  );

  const handleRefresh = useCallback(async () => {
    setIsLoading(true);
    await fetchCarts();
  }, [fetchCarts]);

  const handleCartPress = useCallback(
    (cartId: string) => {
      router.push({ pathname: '/(cart)/[id]', params: { id: cartId } });
    },
    [router]
  );

  const renderCart: ListRenderItem<ApiCartResponse> = useCallback(
    ({ item: cart, index }) => {
      const { usage, exceeded } = calcBudgetUsage(cart);
      const colorKey = getCartColorKey(cart.id) as keyof typeof theme.colors;
      const spentBs = cart.totalEstimatedBs ?? 0;
      const spentUsd = cart.totalEstimatedUsd ?? 0;
      const totalBs = formatAmount(spentBs);
      const totalUsd = formatUsd(spentUsd);

      return (
        <FadeIn delay={index < 6 ? index * 40 : 0} distance={12}>
          <HistoryCard
            cartId={cart.id}
            storeName={cart.supermarketName}
            date={formatDate(cart.createdAt)}
            icon={getCartIcon(cart.id)}
            iconColor={theme.colors[colorKey]}
            status={getStatus(cart.isActive)}
            totalBs={totalBs}
            totalUsd={totalUsd}
            hasBudget={cart.hasBudget}
            budgetUsage={usage}
            exceeded={exceeded}
            onPress={handleCartPress}
          />
        </FadeIn>
      );
    },
    [handleCartPress]
  );

  const listData = error || (isLoading && carts.length === 0) ? [] : carts;

  const listHeader = useMemo(
    () => (
      <View style={styles.historyList}>
        <FadeIn>
          <HeroSection
            title="Historial de Compras"
            subtitle="Revisa tus gastos pasados y optimiza tu presupuesto."
          />
        </FadeIn>

        <AdBanner screen="history" />

        {isOfflineData && (
          <Text
            style={{ fontSize: 10, color: theme.colors.ash, textAlign: 'center', marginBottom: 8 }}
          >
            Datos locales sin conexión
          </Text>
        )}
      </View>
    ),
    [isOfflineData]
  );

  const listEmpty = useMemo(() => {
    if (error) {
      return (
        <View style={styles.emptyState}>
          <MaterialIcons name="error-outline" size={48} color={theme.colors.coralRed} />
          <Text
            style={[
              styles.emptyStateText,
              { color: theme.colors.coralRed, marginTop: theme.spacing.md },
            ]}
          >
            {error}
          </Text>
        </View>
      );
    }

    if (isLoading) {
      return (
        <View style={styles.historyList}>
          {[0, 1, 2].map(i => (
            <Skeleton key={i} height={104} radius={10} />
          ))}
        </View>
      );
    }

    return (
      <FadeIn delay={200} distance={12}>
        <EmptyCartsState text="Aún no tienes carritos" />
      </FadeIn>
    );
  }, [error, isLoading]);

  const listFooter = useMemo(() => {
    if (error || listData.length === 0) return null;
    return (
      <FadeIn delay={240} distance={12}>
        <EmptyCartsState text="Fin del historial actual" />
      </FadeIn>
    );
  }, [error, listData.length]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Image source={MERKI_LOGO} style={styles.headerLogo} contentFit="contain" />
      </View>
      <FlatList
        data={listData}
        renderItem={renderCart}
        keyExtractor={keyExtractor}
        ItemSeparatorComponent={ItemSeparator}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        contentContainerStyle={listContentStyle}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={handleRefresh} />}
      />
    </View>
  );
}
