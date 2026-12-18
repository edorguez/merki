import { StyleSheet, Text, View } from 'react-native';
import { ContactRound, Landmark, Smartphone } from 'lucide-react-native';
import { Badge } from '@/components/kit/ui/badge';
import { Card, CardTitle } from '@/components/kit/ui/card';
import { theme } from '@/styles/theme';
import { formatAmount, formatBs, formatUsd } from '@/utils/currency';

interface PaymentSummaryCardProps {
  periodLabel: string;
  rate: number;
  usd: number;
  bs: number;
  recipient: { bankName: string; phone: string; identification: string } | null;
}

export function PaymentSummaryCard({
  periodLabel,
  rate,
  usd,
  bs,
  recipient,
}: PaymentSummaryCardProps) {
  const rows = recipient
    ? [
        { Icon: Landmark, label: 'Banco', value: recipient.bankName },
        { Icon: Smartphone, label: 'Teléfono', value: recipient.phone },
        { Icon: ContactRound, label: 'Cédula', value: recipient.identification },
      ]
    : [];
  return (
    <Card>
      <View style={styles.row}>
        <CardTitle style={styles.plan}>
          {periodLabel ? `Premium · ${periodLabel}` : 'Premium'}
        </CardTitle>
        <Badge variant="soft" tone="accent" size="sm">
          {rate > 0 ? 'BCV ' + formatAmount(rate) : 'Tasa no disponible'}
        </Badge>
      </View>
      <View style={styles.amountRow}>
        <Text style={styles.amount}>{bs > 0 ? formatBs(bs) : 'Monto no disponible'}</Text>
        <Text style={styles.usd}>{formatUsd(usd)}</Text>
      </View>
      {recipient ? (
        <>
          {bs > 0 && <Text style={styles.label}>Transfiere el monto exacto a estos datos.</Text>}
          <View style={styles.divider} />
          {rows.map(({ Icon, label, value }) => (
            <View key={label} style={styles.row}>
              <Icon size={theme.iconSize.sm} color={theme.colors.textSecondary} />
              <Text style={styles.label}>{label}</Text>
              <Text selectable style={[styles.value, styles.detail]}>
                {value}
              </Text>
            </View>
          ))}
        </>
      ) : (
        <Text style={styles.label}>
          Los datos de Pago Móvil no están disponibles en este momento. Intenta más tarde o contacta
          soporte.
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.xs },
  amountRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: theme.spacing.xs,
  },
  plan: { flexGrow: 1 },
  amount: {
    color: theme.colors.primaryText,
    fontSize: theme.typography.fontSize.headlineSmall,
    fontWeight: theme.typography.fontWeight.bold,
  },
  usd: {
    color: theme.colors.textSecondary,
    fontSize: theme.typography.fontSize.sm,
    fontWeight: theme.typography.fontWeight.regular,
  },
  value: {
    color: theme.colors.pepper,
    fontSize: theme.typography.fontSize.sm,
    fontWeight: theme.typography.fontWeight.semibold,
  },
  detail: { flexGrow: 1, textAlign: 'right' },
  label: { color: theme.colors.onSurface, fontSize: theme.typography.fontSize.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.outlineVariant },
});
