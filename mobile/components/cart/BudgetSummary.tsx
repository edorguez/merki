import { createStyleSheet } from '@/styles/createStyleSheet';
import { Text, View } from 'react-native';
import { Card } from '@/components/kit/ui/card';
import { Progress } from '@/components/kit/ui/progress';
import { AnimatedAmount } from '@/components/shared/AnimatedAmount';
import { Icon } from '@/components/shared/Icon';
import { useBCV } from '@/store/bcvStore';
import { theme, useAppTheme } from '@/styles/theme';
import { formatBs, formatUsd } from '@/utils/currency';
import { fromCents, roundCurrency, toCents } from '@/utils/priceUtils';

const { spacing, typography, borderRadius, iconSize } = theme;

interface BudgetSummaryProps {
  totalBs: number;
  totalUsd: number;
  hasBudget: boolean;
  budgetBs: number;
  budgetUsd: number;
}

export function BudgetSummary({
  totalBs,
  totalUsd,
  hasBudget,
  budgetBs,
  budgetUsd,
}: BudgetSummaryProps) {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = getStyles(theme);

  const { rate: bcvRate } = useBCV();

  const budgetCents = toCents(budgetBs);
  const totalCents = toCents(totalBs);
  const budgetAvailable = hasBudget && budgetCents > 0;
  const isOverBudget = budgetAvailable && totalCents > budgetCents;
  const overBudgetAmount = budgetAvailable ? fromCents(Math.max(0, totalCents - budgetCents)) : 0;
  const remainingBs = budgetAvailable ? fromCents(Math.max(0, budgetCents - totalCents)) : 0;
  const progressPercentage = budgetAvailable ? Math.min(100, (totalCents / budgetCents) * 100) : 0;
  const bsPerUsd =
    budgetAvailable && budgetUsd > 0 ? budgetBs / budgetUsd : (bcvRate?.usdRate ?? 0);
  const overBudgetUsd = bsPerUsd > 0 ? roundCurrency(overBudgetAmount / bsPerUsd) : 0;
  const remainingUsd = bsPerUsd > 0 ? roundCurrency(remainingBs / bsPerUsd) : 0;

  return (
    <Card padding={spacing.sm} gap={spacing.xs} style={styles.container}>
      {budgetAvailable ? (
        <View style={styles.row}>
          <Text style={styles.limitLabel}>{`LÍMITE: ${formatBs(budgetBs)}`}</Text>
          <Text style={styles.limitUsd}>{`(${formatUsd(budgetUsd)})`}</Text>
        </View>
      ) : null}

      <View style={styles.totalBlock}>
        <Text style={styles.totalLabel}>TOTAL ACUMULADO</Text>
        <View style={styles.totalAmountRow}>
          <AnimatedAmount style={styles.totalBs}>{formatBs(totalBs)}</AnimatedAmount>
          <AnimatedAmount style={styles.totalUsd}>{`(${formatUsd(totalUsd)})`}</AnimatedAmount>
        </View>
      </View>

      {budgetAvailable ? (
        <View style={styles.budgetFooter}>
          <Progress
            value={progressPercentage}
            size="md"
            celebrate={false}
            color={isOverBudget ? colors.error : colors.primary}
            trackColor={isOverBudget ? colors.errorContainer : colors.surfaceContainerHigh}
          />
          {isOverBudget ? (
            <View style={styles.warningContainer}>
              <View style={styles.warningLeft}>
                <Icon name="warning" size={iconSize.sm} color={colors.error} />
                <Text style={styles.warningText}>
                  {`Excedido por ${formatBs(overBudgetAmount)}`}
                </Text>
              </View>
              <Text style={[styles.warningText, styles.usdRight]}>
                {`(${formatUsd(overBudgetUsd)})`}
              </Text>
            </View>
          ) : (
            <View style={styles.row}>
              <Text style={styles.remainingLabel}>{`Disponible: ${formatBs(remainingBs)}`}</Text>
              <Text style={styles.remainingUsd}>{`(${formatUsd(remainingUsd)})`}</Text>
            </View>
          )}
        </View>
      ) : null}
    </Card>
  );
}

const getStyles = createStyleSheet(({ colors }) => ({
  container: {
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: spacing.xxs,
    alignItems: 'center',
    columnGap: spacing.xs,
  },
  limitLabel: {
    ...typography.label,
    textTransform: 'uppercase',
    color: colors.onSurfaceVariant,
    flexShrink: 1,
  },
  limitUsd: {
    ...typography.action,
    fontVariant: ['tabular-nums'],
    color: colors.onSurfaceVariant,
    maxWidth: '100%',
  },
  totalBlock: {
    gap: 2,
  },
  totalLabel: { ...typography.label, textTransform: 'uppercase', color: colors.onSurface },
  totalAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: spacing.xxs,
    alignItems: 'baseline',
    columnGap: spacing.xs,
  },
  totalBs: { ...typography.display, fontVariant: ['tabular-nums'], color: colors.onSurface },
  totalUsd: { ...typography.action, fontVariant: ['tabular-nums'], color: colors.onSurfaceVariant },
  budgetFooter: {
    gap: 6,
  },
  remainingLabel: { ...typography.label, color: colors.graphite, flexShrink: 1 },
  remainingUsd: {
    ...typography.action,
    fontVariant: ['tabular-nums'],
    color: colors.graphite,
    maxWidth: '100%',
  },
  warningContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: spacing.xxs,
    alignItems: 'center',
    columnGap: spacing.xs,
    paddingVertical: 6,
    paddingHorizontal: spacing.xs,
    backgroundColor: colors.coralRed + '08',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.coralRed + '20',
  },
  warningLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    flexShrink: 1,
  },
  warningText: { ...typography.body, color: colors.error, flexShrink: 1 },
  usdRight: {
    fontVariant: ['tabular-nums'],
    maxWidth: '100%',
  },
}));
