import { forwardRef, memo, useCallback, useMemo, type ComponentRef } from 'react';
import { StyleSheet, Text, type StyleProp, type TextInput, type ViewStyle } from 'react-native';
import { FloatingInput } from '@/components/kit/ui/floating-input';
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
const SCALE = 10 ** PRECISION;
const THOUSANDS_RE = /\B(?=(\d{3})+(?!\d))/g;

const formatCurrencyValue = (value: number | null): string => {
  if (value == null || !Number.isFinite(value)) return '';
  const cents = Math.round(Math.abs(value) * SCALE);
  const raw = String(cents).padStart(PRECISION + 1, '0');
  const intPart = raw.slice(0, -PRECISION).replace(THOUSANDS_RE, '.');
  const fracPart = raw.slice(-PRECISION);
  return `${value < 0 && cents > 0 ? '-' : ''}${intPart},${fracPart}`;
};

const parseCurrencyValue = (raw: string): number | null => {
  const digits = raw.replace(/\D+/g, '');
  if (!digits || /^0+$/.test(digits)) return null;
  return Number(digits) / SCALE;
};

export const CurrencyAmountInput = memo(
  forwardRef<ComponentRef<typeof TextInput>, CurrencyAmountInputProps>(function CurrencyAmountInput(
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
    const appTheme = useAppTheme();
    const floatingInputProps = useFloatingInputProps();

    const handleChange = useCallback(
      (raw: string) => {
        const next = parseCurrencyValue(raw);
        if (next === null || next <= maxValue) {
          onValueChange(next);
        }
      },
      [maxValue, onValueChange]
    );

    const inputStyle = useMemo(
      () => [styles.input, { color: appTheme.colors.text }],
      [appTheme.colors.text]
    );

    const leftAdornment = useMemo(
      () => (
        <Text style={[styles.symbol, { color: appTheme.colors.textSecondary }]}>
          {currencySymbol}
        </Text>
      ),
      [appTheme.colors.textSecondary, currencySymbol]
    );

    return (
      <FloatingInput
        ref={ref}
        {...floatingInputProps}
        label={label}
        accessibilityLabel={accessibilityLabel ?? `${label} (${currencySymbol})`}
        keyboardType="number-pad"
        value={formatCurrencyValue(value)}
        onChangeText={handleChange}
        editable={editable}
        clearable={editable}
        importantForAutofill="no"
        error={error}
        style={style}
        inputStyle={inputStyle}
        left={leftAdornment}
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
    paddingRight: theme.spacing.xs,
    ...theme.typography.body,
    fontVariant: ['tabular-nums'],
  },
});
