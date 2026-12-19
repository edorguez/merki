import { StyleSheet, Text, View } from 'react-native';
import { Card, CardTitle } from '@/components/kit/ui/card';
import { Icon } from '@/components/shared/Icon';
import type { Cart } from '@/store/cartStore';
import { createStyleSheet } from '@/styles/createStyleSheet';
import { useAppTheme } from '@/styles/theme';
import { formatBs, formatUsd } from '@/utils/currency';

interface CartSummaryCardProps {
  cart: Pick<Cart, 'supermarket' | 'products' | 'totalBs' | 'totalUsd'>;
}

export function CartSummaryCard({ cart }: CartSummaryCardProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);
  const count = cart.products.length;

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Icon name="store" size={theme.iconSize.md} color={theme.colors.primaryText} />
        </View>
        <View style={styles.details}>
          <CardTitle>{cart.supermarket}</CardTitle>
          <Text style={styles.label}>{count === 1 ? '1 producto' : `${count} productos`}</Text>
        </View>
      </View>
      <View style={styles.divider} />
      <View>
        <Text style={styles.label}>Total estimado</Text>
        <View style={styles.totals}>
          <Text style={styles.bs}>{formatBs(cart.totalBs)}</Text>
          <Text style={styles.usd}>{formatUsd(cart.totalUsd)}</Text>
        </View>
      </View>
    </Card>
  );
}

const getStyles = createStyleSheet(({ colors, spacing, typography, borderRadius, sizes }) => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: {
    backgroundColor: colors.primaryContainer,
    borderRadius: borderRadius.lg,
    height: sizes.iconButton,
    width: sizes.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: { flex: 1 },
  label: { ...typography.label, color: colors.onSurface },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.outlineVariant },
  totals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: spacing.xs,
  },
  bs: { ...typography.display, fontVariant: ['tabular-nums'], color: colors.pepper },
  usd: { ...typography.action, fontVariant: ['tabular-nums'], color: colors.onSurface },
}));
