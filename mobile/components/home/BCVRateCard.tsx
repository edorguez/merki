import { createStyleSheet } from '@/styles/createStyleSheet';
import { View, Text, AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { Badge } from '@/components/kit/ui/badge';
import { Card } from '@/components/kit/ui/card';
import { AnimatedAmount } from '@/components/shared/AnimatedAmount';
import { RatePlaceholder } from '@/components/shared/LoadingPlaceholders';
import { Button } from '@/components/Button';
import { theme, useAppTheme } from '@/styles/theme';
import { useBCV, type BCVRateRef } from '@/store/bcvStore';
import { formatBs } from '@/utils/currency';
import { formatDate } from '@/utils/dateUtils';

const { spacing, typography, borderRadius } = theme;

export const BCVRateCard = forwardRef<BCVRateRef, object>((_props, ref) => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = getStyles(theme);

  const { rate, isLoading, error, refresh, loadRate } = useBCV();
  const appStateRef = useRef(AppState.currentState);

  useFocusEffect(
    useCallback(() => {
      loadRate();
    }, [loadRate])
  );

  useImperativeHandle(ref, () => ({ refresh }), [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (appStateRef.current?.match(/inactive|background/) && nextState === 'active') {
        loadRate();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [loadRate]);

  if (error && !rate) {
    return (
      <Card padding={spacing.md} gap={spacing.sm} style={[styles.card, styles.errorCard]}>
        <View style={styles.header}>
          <Badge variant="dot" color={colors.emberOrange} size="sm" style={styles.badge}>
            Tasa BCV
          </Badge>
        </View>
        <Text style={styles.errorText}>Tasa BCV no disponible</Text>
        <View style={styles.retryRow}>
          <Button title="Reintentar" variant="outline" size="sm" onPress={() => loadRate(true)} />
        </View>
      </Card>
    );
  }

  if (isLoading && !rate) {
    return (
      <Card padding={spacing.md} gap={spacing.sm} style={styles.card}>
        <RatePlaceholder />
      </Card>
    );
  }

  if (!rate) return null;

  return (
    <Card padding={spacing.md} gap={spacing.sm} style={styles.card}>
      <View style={styles.header}>
        <Badge variant="dot" pulse tone="success" size="sm" style={styles.badge}>
          Tasa BCV
        </Badge>
        {rate.createdAt ? (
          <Text style={styles.dateText}>{`Datos del ${formatDate(rate.createdAt)}`}</Text>
        ) : null}
      </View>

      <View style={styles.ratesTray}>
        <View style={styles.rateColumn}>
          <Text style={styles.currencyLabel}>1 USD</Text>
          <AnimatedAmount style={styles.usdValue}>{formatBs(rate.usdRate)}</AnimatedAmount>
        </View>
        <View style={styles.divider} />
        <View style={styles.rateColumn}>
          <Text style={styles.currencyLabel}>1 EUR</Text>
          <AnimatedAmount style={styles.eurValue}>{formatBs(rate.eurRate)}</AnimatedAmount>
        </View>
      </View>
    </Card>
  );
});

BCVRateCard.displayName = 'BCVRateCard';

const getStyles = createStyleSheet(({ colors }) => ({
  card: {
    borderLeftWidth: 4,
    borderLeftColor: colors.meadowGreen,
  },
  errorCard: {
    borderLeftColor: colors.emberOrange,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  badge: {
    alignSelf: 'center',
  },
  dateText: { ...typography.caption, color: colors.smoke, textAlign: 'right', flexShrink: 1 },
  ratesTray: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.parchmentCard,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
  },
  rateColumn: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  divider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: colors.stoneSurface,
  },
  currencyLabel: { ...typography.label, color: colors.graphite },
  usdValue: { ...typography.title, fontVariant: ['tabular-nums'], color: colors.primaryText },
  eurValue: { ...typography.title, fontVariant: ['tabular-nums'], color: colors.graphite },
  errorText: { ...typography.body, color: colors.alertText },
  retryRow: {
    alignSelf: 'flex-start',
  },
}));
