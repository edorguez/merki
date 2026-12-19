import { createStyleSheet } from '@/styles/createStyleSheet';
import { forwardRef, useCallback, useImperativeHandle } from 'react';
import { View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { HistoryCard } from '@/components/history/HistoryCard';
import { Carousel } from '@/components/kit/ui/carousel';
import { EmptyCartsState } from '@/components/shared/EmptyCartsState';
import { Icon } from '@/components/shared/Icon';
import { useCartHistory } from '@/hooks/useCartHistory';
import { useAppTheme } from '@/styles/theme';
import type { ApiCartResponse } from '@/types';

export interface LatestCartsSectionRef {
  refresh: () => Promise<void>;
}

interface LatestCartsSectionProps {
  userId?: string;
}
const keyExtractor = (cart: ApiCartResponse) => cart.id;

export const LatestCartsSection = forwardRef<LatestCartsSectionRef, LatestCartsSectionProps>(
  ({ userId }, ref) => {
    const theme = useAppTheme();
    const styles = getStyles(theme);

    const router = useRouter();
    const { carts, loading, failed, isOffline, refresh } = useCartHistory(userId, 5);
    useImperativeHandle(ref, () => ({ refresh }), [refresh]);
    const open = useCallback(
      (id: string) => router.push({ pathname: '/(cart)/[id]', params: { id } }),
      [router]
    );
    const renderItem = useCallback(
      ({ item }: { item: ApiCartResponse }) => (
        <HistoryCard cart={item} variant="recent" onPress={open} />
      ),
      [open]
    );

    return (
      <View style={styles.section}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Últimos carritos
          </Text>
          {carts.length > 0 ? (
            <Button
              title="Ver todos"
              variant="ghost"
              size="sm"
              trailingIcon={
                <Icon
                  name="chevron-right"
                  size={theme.iconSize.sm}
                  color={theme.colors.primaryPressed}
                />
              }
              onPress={() => router.push({ pathname: '/history' })}
            />
          ) : null}
        </View>
        {carts.length === 0 ? (
          <EmptyCartsState
            loading={loading}
            failed={failed}
            isOffline={isOffline}
            onRetry={refresh}
          />
        ) : carts.length === 1 ? (
          <HistoryCard cart={carts[0]} variant="recent" onPress={open} />
        ) : (
          <Carousel
            key={carts.map(keyExtractor).join(':')}
            data={carts}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            height="auto"
            itemWidth={0.84}
            gap={theme.spacing.xs}
            pagination="expanding"
            effect="flat"
            autoplay={false}
            accent={theme.colors.primary}
          />
        )}
      </View>
    );
  }
);
LatestCartsSection.displayName = 'LatestCartsSection';
const getStyles = createStyleSheet(theme => ({
  section: { gap: theme.spacing.xs },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  title: { ...theme.typography.title, color: theme.colors.pepper },
}));
