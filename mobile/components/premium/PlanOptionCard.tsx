import { createStyleSheet } from '@/styles/createStyleSheet';
import { Pressable, Text, View } from 'react-native';
import { Badge } from '@/components/kit/ui/badge';
import { Card } from '@/components/kit/ui/card';
import { useAppTheme } from '@/styles/theme';
import { formatUsd } from '@/utils/currency';
import { fromCents } from '@/utils/priceUtils';

interface PlanOptionCardProps {
  label: string;
  months: number;
  priceCents: number;
  savingsPercent: number;
  selected: boolean;
  onSelect: () => void;
}

export function PlanOptionCard({
  label,
  months,
  priceCents,
  savingsPercent,
  selected,
  onSelect,
}: PlanOptionCardProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const price = formatUsd(fromCents(priceCents));
  const detail =
    months === 1 ? 'Cada mes' : `${formatUsd(fromCents(Math.round(priceCents / months)))} al mes`;
  const savings = savingsPercent ? `, ahorras ${savingsPercent}%` : '';

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${label}, ${price}, ${detail}${savings}`}
      onPress={onSelect}
    >
      <Card style={selected ? styles.selected : undefined}>
        <View style={styles.row}>
          <View style={[styles.radio, selected && styles.checked]}>
            {selected && <View style={styles.dot} />}
          </View>
          <View style={styles.details}>
            <View style={styles.row}>
              <Text style={styles.title}>{label}</Text>
              {savingsPercent > 0 && (
                <Badge variant="soft" tone="accent" size="sm">{`−${savingsPercent} %`}</Badge>
              )}
            </View>
            <Text style={styles.detail}>{detail}</Text>
          </View>
          <Text style={styles.title}>{price}</Text>
        </View>
      </Card>
    </Pressable>
  );
}

const getStyles = createStyleSheet(theme => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, flexWrap: 'wrap' },
  details: { flex: 1, gap: theme.spacing.xxs },
  selected: { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.primary },
  radio: {
    borderRadius: theme.borderRadius.full,
    borderWidth: 2,
    borderColor: theme.colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
    width: theme.iconSize.md,
    height: theme.iconSize.md,
  },
  checked: { borderColor: theme.colors.primary },
  dot: {
    width: theme.spacing.sm,
    height: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.primary,
  },
  title: { ...theme.typography.title, color: theme.colors.pepper },
  detail: { ...theme.typography.body, color: theme.colors.onSurface },
}));
