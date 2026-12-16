import { StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/kit/ui/badge';
import { AnimatedAmount } from '@/components/shared/AnimatedAmount';
import { Icon } from '@/components/shared/Icon';
import { alpha } from '@/lib/kit';
import { useAppTheme } from '@/styles/theme';
import { formatAmount, formatBs, formatUsd } from '@/utils/currency';
import { roundCurrency } from '@/utils/priceUtils';

export interface PriceConversionCardProps {
  sourceCurrency: 'BS' | 'USD';
  unitBs: number | null;
  unitUsd: number | null;
  quantity: number;
  exchangeRate: number;
}

export function PriceConversionCard({
  sourceCurrency,
  unitBs,
  unitUsd,
  quantity,
  exchangeRate,
}: PriceConversionCardProps) {
  const theme = useAppTheme();
  const hasRate = exchangeRate > 0;
  const convertedValue = sourceCurrency === 'BS' ? (unitUsd ?? 0) : (unitBs ?? 0);
  const convertedDisplay =
    sourceCurrency === 'BS' ? formatUsd(convertedValue) : formatBs(convertedValue);

  const safeUnitBs = unitBs ?? 0;
  const safeUnitUsd = unitUsd ?? 0;
  const showTotal = hasRate && quantity > 1 && (safeUnitBs > 0 || safeUnitUsd > 0);
  const totalBs = roundCurrency(safeUnitBs * quantity);
  const totalUsd = roundCurrency(safeUnitUsd * quantity);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: hasRate
            ? alpha(theme.colors.primary, 0.06)
            : alpha(theme.colors.warning, 0.1),
          borderColor: hasRate
            ? alpha(theme.colors.primary, 0.18)
            : alpha(theme.colors.warning, 0.3),
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.left}>
          <View
            style={[
              styles.iconPill,
              {
                backgroundColor: hasRate
                  ? alpha(theme.colors.primary, 0.14)
                  : alpha(theme.colors.warning, 0.2),
              },
            ]}
          >
            <Icon
              name={hasRate ? 'swap-vert' : 'warning'}
              size={18}
              color={hasRate ? theme.colors.primary : theme.colors.warning}
            />
          </View>
          <View style={styles.amountCol}>
            <Text style={[styles.caption, { color: theme.colors.textSecondary }]}>
              {hasRate ? 'Equivale a' : 'Tasa BCV no disponible'}
            </Text>
            {hasRate ? (
              <AnimatedAmount style={[styles.convertedAmount, { color: theme.colors.onSurface }]}>
                {convertedDisplay}
              </AnimatedAmount>
            ) : (
              <Text style={[styles.unavailableHint, { color: theme.colors.textSecondary }]}>
                Verifica tu conexión para convertir
              </Text>
            )}
          </View>
        </View>

        {hasRate ? (
          <Badge style={styles.rateBadge} variant="soft" tone="neutral" size="sm">
            {`BCV ${formatAmount(exchangeRate)}`}
          </Badge>
        ) : null}
      </View>

      {showTotal ? (
        <View style={[styles.totalRow, { borderTopColor: alpha(theme.colors.primary, 0.14) }]}>
          <Text style={[styles.totalLabel, { color: theme.colors.textSecondary }]}>
            {`Total (${quantity} uds)`}
          </Text>
          <Text style={[styles.totalValue, { color: theme.colors.onSurface }]}>
            {`${formatBs(totalBs)} · ${formatUsd(totalUsd)}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  rateBadge: { alignSelf: 'center' },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  caption: {
    fontSize: 13,
    fontWeight: '400',
  },
  convertedAmount: {
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  unavailableHint: {
    fontSize: 13,
    fontWeight: '400',
  },
  totalRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '400',
  },
  totalValue: {
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
