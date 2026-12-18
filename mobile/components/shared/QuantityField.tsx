import { StyleSheet, Text, View } from 'react-native';
import { Stepper } from '@/components/kit/ui/stepper';
import { Icon } from './Icon';
import { theme } from '@/styles/theme';

interface QuantityFieldProps {
  value: number;
  onValueChange: (value: number) => void;
  max?: number;
  disabled?: boolean;
}

export function QuantityField({ value, onValueChange, max, disabled }: QuantityFieldProps) {
  return (
    <View
      style={[
        styles.stepperRow,
        {
          backgroundColor: theme.colors.surfaceContainerLow,
          borderColor: theme.colors.stoneSurface,
          borderRadius: theme.borderRadius.md,
          minHeight: theme.spacing.xxl,
        },
      ]}
    >
      <View style={styles.stepperLabelRow}>
        <Icon name="numbers" size={18} color={theme.colors.textSecondary} />
        <Text style={[styles.stepperLabel, { color: theme.colors.textSecondary }]}>Cantidad</Text>
      </View>
      <Stepper
        variant="filled"
        size="sm"
        accessibilityLabel="Cantidad"
        min={1}
        max={max}
        repeat={false}
        disabled={disabled}
        value={value}
        onValueChange={onValueChange}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  stepperRow: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 6,
  },
  stepperLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  stepperLabel: {
    fontSize: theme.typography.fontSize.sm,
    fontWeight: theme.typography.fontWeight.regular,
  },
});
