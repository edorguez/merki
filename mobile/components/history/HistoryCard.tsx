import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/kit/ui/badge';
import { Card } from '@/components/kit/ui/card';
import { Progress } from '@/components/kit/ui/progress';
import { Icon } from '@/components/shared/Icon';
import { createCardStyles } from '@/styles/cards';
import { theme } from '@/styles/theme';
import type { ApiCartResponse } from '@/types';
import { formatAmount, formatUsd } from '@/utils/currency';
import { formatDate } from '@/utils/dateUtils';
import { toCents } from '@/utils/priceUtils';

const { colors, spacing, typography, borderRadius, iconSize } = theme;

interface HistoryCardProps {
  cart: ApiCartResponse;
  variant: 'recent' | 'history';
  onPress: (id: string) => void;
}

function CartStatus({ active }: { active: boolean }) {
  const color = active ? colors.primaryPressed : colors.completedBlue;
  return (
    <Badge
      size="sm"
      variant="soft"
      color={color}
      style={styles.badge}
      icon={
        <Icon name={active ? 'shopping-cart' : 'check-circle'} size={iconSize.xs} color={color} />
      }
    >
      {active ? 'Activo' : 'Completado'}
    </Badge>
  );
}

function CartTotals({ cart }: { cart: ApiCartResponse }) {
  return (
    <View style={styles.totals}>
      <View style={styles.totalColumn}>
        <Text style={styles.caption}>Total Bs.</Text>
        <Text style={styles.amount}>{formatAmount(cart.totalEstimatedBs ?? 0)}</Text>
      </View>
      <View style={styles.totalColumn}>
        <Text style={styles.caption}>Total USD</Text>
        <Text style={styles.amount}>{formatUsd(cart.totalEstimatedUsd ?? 0)}</Text>
      </View>
    </View>
  );
}

function budgetUsage(cart: ApiCartResponse) {
  const pairs = [
    [cart.totalEstimatedBs, cart.budgetBs],
    [cart.totalEstimatedUsd, cart.budgetUsd],
  ];
  for (const [total, budget] of pairs) {
    const limit = toCents(budget);
    if (limit <= 0 || total == null) continue;
    const spent = toCents(total);
    const percent = Math.round((spent / limit) * 100);
    const exceeded = spent > limit;
    return { percent, exceeded };
  }
  return { percent: 0, exceeded: false };
}

function CartBudget({ cart }: { cart: ApiCartResponse }) {
  if (!cart.hasBudget)
    return (
      <View style={styles.noBudget}>
        <Icon name="payments" size={iconSize.sm} color={colors.graphite} />
        <Text style={styles.caption}>Sin presupuesto</Text>
      </View>
    );
  const { percent, exceeded } = budgetUsage(cart);
  return (
    <View style={styles.budget}>
      <View style={styles.row}>
        <Text style={[styles.caption, exceeded && styles.warning]}>
          {exceeded ? 'Presupuesto excedido' : 'Presupuesto usado'}
        </Text>
        <Text style={[styles.percent, exceeded && styles.warning]}>
          {exceeded && percent === 100 ? '>100%' : percent + '%'}
        </Text>
      </View>
      <Progress
        value={Math.min(percent, 100)}
        size="md"
        celebrate={false}
        color={exceeded ? colors.error : colors.primary}
        trackColor={exceeded ? colors.errorContainer : colors.surfaceContainerHigh}
      />
    </View>
  );
}

export const HistoryCard = memo(function HistoryCard({ cart, variant, onPress }: HistoryCardProps) {
  const active = cart.isActive;
  const date = formatDate(cart.createdAt) || '\u00A0';
  const open = () => onPress(cart.id);
  if (variant === 'recent') {
    const tint = active ? colors.primaryPressed : colors.pepper;
    return (
      <Card
        padding={spacing.sm}
        gap={spacing.xs}
        fillHeight
        onPress={open}
        style={[styles.recent, active && styles.active]}
      >
        <View style={styles.row}>
          <CartStatus active={active} />
          <Text style={styles.caption}>{date}</Text>
        </View>
        <View style={styles.store}>
          <View style={[styles.storeIcon, active && styles.activeIcon]}>
            <Icon name="store" size={iconSize.lg} color={tint} />
          </View>
          <Text
            accessibilityLabel={cart.supermarketName}
            numberOfLines={1}
            style={[styles.title, styles.recentTitle]}
          >
            {cart.supermarketName}
          </Text>
        </View>
        <CartBudget cart={cart} />
        <View style={[styles.action, active && styles.activeDivider]}>
          <Text style={[styles.actionLabel, { color: tint }]}>
            {active ? 'Continuar compra' : 'Ver detalles'}
          </Text>
          <Icon name="arrow-forward" size={iconSize.md} color={tint} />
        </View>
      </Card>
    );
  }
  return (
    <Card padding={spacing.sm} gap={spacing.xs} onPress={open} style={styles.history}>
      <View style={styles.row}>
        <View style={styles.details}>
          <Text accessibilityLabel={cart.supermarketName} numberOfLines={1} style={styles.title}>
            {cart.supermarketName}
          </Text>
          <Text style={styles.caption}>{date}</Text>
        </View>
        <CartStatus active={active} />
      </View>
      <CartTotals cart={cart} />
      <CartBudget cart={cart} />
    </Card>
  );
});

const row = { flexDirection: 'row', alignItems: 'center', gap: spacing.xs } as const;
const styles = StyleSheet.create({
  row: { ...row, justifyContent: 'space-between' },
  // Reserve the longer status width so the date has the same room in both states.
  badge: { alignSelf: 'center', minWidth: 104, justifyContent: 'center' },
  caption: {
    fontSize: typography.fontSize.xs,
    lineHeight: spacing.md,
    color: colors.graphite,
    flexShrink: 1,
  },
  title: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.bold,
    color: colors.pepper,
    letterSpacing: typography.letterSpacing.lg,
  },
  history: { ...createCardStyles(theme).base, width: '100%', borderRadius: borderRadius.xl },
  details: { flex: 1, minWidth: 0 },
  totals: {
    ...row,
    flexWrap: 'wrap',
    backgroundColor: colors.parchmentCard,
    padding: spacing.xs,
    borderRadius: borderRadius.lg,
  },
  totalColumn: { flexGrow: 1, maxWidth: '100%' },
  amount: {
    fontVariant: ['tabular-nums'],
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.bold,
    color: colors.pepper,
  },
  // Match the height of a caption plus the 8pt progress track and 4pt gap.
  noBudget: { ...row, paddingVertical: spacing.sm / 2 },
  budget: { gap: spacing.xxs },
  percent: {
    lineHeight: spacing.md,
    flexShrink: 1,
    fontWeight: typography.fontWeight.bold,
    fontSize: typography.fontSize.xs,
    color: colors.pepper,
  },
  warning: { color: colors.secondaryText },
  recent: {
    width: '100%',
    backgroundColor: colors.white,
    borderColor: colors.surfaceContainerHigh,
    borderWidth: 1,
    borderRadius: borderRadius.xl,
  },
  active: { backgroundColor: colors.primaryContainer, borderColor: colors.primary + '33' },
  store: row,
  storeIcon: {
    padding: spacing.xxs,
    borderRadius: borderRadius.md,
    backgroundColor: colors.parchmentCard,
  },
  activeIcon: { backgroundColor: colors.white },
  recentTitle: { flex: 1, minWidth: 0, fontSize: typography.fontSize.lg },
  action: {
    ...row,
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.stoneSurface,
    marginTop: 'auto',
    paddingTop: spacing.xs,
  },
  actionLabel: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
    flexShrink: 1,
  },
  activeDivider: { borderTopColor: colors.primary + '33' },
});
