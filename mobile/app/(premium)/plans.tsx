import { createStyleSheet } from '@/styles/createStyleSheet';
import { useBackOrReplace } from '@/hooks/useBackOrReplace';
import { useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Card, CardTitle } from '@/components/kit/ui/card';
import { PlanOptionCard } from '@/components/premium/PlanOptionCard';
import { PremiumBenefits } from '@/components/premium/PremiumBenefits';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { useAppTheme } from '@/styles/theme';
import { formatUsd } from '@/utils/currency';
import { fromCents } from '@/utils/priceUtils';

const plans = [
  {
    id: 'monthly',
    label: 'Mensual',
    months: 1,
    priceCents: 399,
    periodLabel: 'Cada mes',
    savingsPercent: 0,
  },
  {
    id: 'quarterly',
    label: '3 meses',
    months: 3,
    priceCents: 999,
    periodLabel: 'Cada 3 meses',
    savingsPercent: 17,
  },
  {
    id: 'annual',
    label: 'Anual',
    months: 12,
    priceCents: 2999,
    periodLabel: 'Cada año',
    savingsPercent: 37,
  },
] as const;

export default function PlansScreen() {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const router = useRouter();
  const goBack = useBackOrReplace('/(tabs)/profile');
  const [selected, setSelected] = useState<(typeof plans)[number]>(plans[0]);
  const total = fromCents(selected.priceCents);

  const handleSubmit = () => {
    router.push({
      pathname: '/(premium)/pago-movil',
      params: {
        billing: selected.id,
        usdPrice: total.toFixed(2),
        periodLabel: selected.periodLabel,
      },
    });
  };

  return (
    <View style={styles.container}>
      <TopAppBar title="Premium" onBackPress={goBack} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Card style={styles.benefits}>
          <CardTitle style={styles.title}>Merki Premium</CardTitle>
          <PremiumBenefits />
        </Card>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Elige tu plan"
          style={styles.options}
        >
          <Text accessibilityRole="header" style={styles.heading}>
            Elige tu plan
          </Text>
          {plans.map(plan => (
            <PlanOptionCard
              key={plan.id}
              label={plan.label}
              months={plan.months}
              priceCents={plan.priceCents}
              savingsPercent={plan.savingsPercent}
              selected={plan.id === selected.id}
              onSelect={() => setSelected(plan)}
            />
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {Platform.OS === 'ios' ? (
          <Text style={styles.note}>
            La compra de Premium estará disponible próximamente en iOS
          </Text>
        ) : (
          <>
            <Text style={styles.note}>Pago Móvil en bolívares a la tasa BCV</Text>
            <Button
              title={`Continuar por ${formatUsd(total)}`}
              onPress={handleSubmit}
              size="lg"
              fullWidth
            />
          </>
        )}
      </View>
    </View>
  );
}

const getStyles = createStyleSheet(theme => ({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.md, gap: theme.spacing.lg },
  options: { gap: theme.spacing.sm },
  benefits: {
    backgroundColor: theme.colors.primaryContainer,
    borderColor: theme.colors.primary + '33',
  },
  title: { ...theme.typography.title, color: theme.colors.onPrimaryContainer },
  heading: { ...theme.typography.title, color: theme.colors.pepper },
  footer: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  note: { ...theme.typography.caption, textAlign: 'center', color: theme.colors.onSurface },
}));
