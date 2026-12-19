import { forwardRef, memo } from 'react';
import { StyleSheet, Text, type StyleProp, type TextInput, type ViewStyle } from 'react-native';
import { formatNumber } from 'react-native-currency-input';
import { Button } from '@/components/kit/ui/button';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { Icon } from '@/components/shared/Icon';
import { useFloatingInputProps } from '@/styles/inputs';
import { theme, useAppTheme } from '@/styles/theme';

export interface CurrencyAmountInputProps {
  label?: string;
  currencySymbol: string;
  value: number | null;
  onValueChange: (value: number | null) => void;
  accessibilityLabel?: string;
  error?: string;
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
  maxValue?: number;
}

const MAX_DEFAULT = 999_999_999_999.99;
const PRECISION = 2;
const FORMAT_OPTIONS = { delimiter: '.', separator: ',', precision: PRECISION } as const;

const formatCurrencyValue = (value: number | null): string =>
  value != null ? formatNumber(value, FORMAT_OPTIONS) : '';

const parseCurrencyValue = (raw: string): number | null => {
  const digits = raw.replace(/\D+/g, '');
  if (!digits) return null;
  return Number(digits) / 10 ** PRECISION;
};

export const CurrencyAmountInput = memo(
  forwardRef<TextInput, CurrencyAmountInputProps>(function CurrencyAmountInput(
    {
      label = 'Precio unitario',
      currencySymbol,
      value,
      onValueChange,
      accessibilityLabel,
      error,
      editable = true,
      style,
      maxValue = MAX_DEFAULT,
    },
    ref
  ) {
    const theme = useAppTheme();
    const floatingInputProps = useFloatingInputProps();

    const handleChange = (raw: string) => {
      const next = parseCurrencyValue(raw);
      if (next === null || next <= maxValue) {
        onValueChange(next);
      }
    };

    return (
      <FloatingInput
        ref={ref}
        {...floatingInputProps}
        label={label}
        accessibilityLabel={accessibilityLabel ?? `${label} (${currencySymbol})`}
        keyboardType="numeric"
        value={formatCurrencyValue(value)}
        onChangeText={handleChange}
        editable={editable}
        importantForAutofill="no"
        error={error}
        style={style}
        inputStyle={[styles.input, { color: theme.colors.text }]}
        left={
          <Text style={[styles.symbol, { color: theme.colors.textSecondary }]}>
            {currencySymbol}
          </Text>
        }
        right={
          editable && value !== null ? (
            <Button
              size="sm"
              variant="ghost"
              accessibilityLabel="Borrar monto"
              onPress={() => onValueChange(null)}
            >
              <Icon name="close" size={16} color={theme.colors.onSurfaceVariant} />
            </Button>
          ) : undefined
        }
      />
    );
  })
);

const styles = StyleSheet.create({
  symbol: {
    ...theme.typography.body,
  },
  input: {
    textAlign: 'right',
    ...theme.typography.body,
    fontVariant: ['tabular-nums'],
  },
});
