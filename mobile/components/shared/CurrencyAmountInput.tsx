import { forwardRef, memo, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  type StyleProp,
  type TextInput,
  type TextInputChangeEvent,
  type ViewStyle,
} from 'react-native';
import {
  dispatchCommand,
  useAnimatedRef,
  useDerivedValue,
  useEvent,
  type AnimatedRef,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { useFloatingInputProps } from '@/styles/inputs';
import { theme, useAppTheme } from '@/styles/theme';
import { fromCents, toCents, toCentsNullable } from '@/utils/priceUtils';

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

const WEB = Platform.OS === 'web';
const DEFAULT_MAX_CENTS = 99_999_999_999_999;

// Null clears the draft. Undefined rejects the edit on both threads.
function parseCents(text: string, limit: number) {
  'worklet';
  const next = Number(text.replace(/\D/g, ''));
  if (!next) return null;
  return Number.isSafeInteger(next) && next <= limit ? next : undefined;
}

function formatCents(cents: number | null) {
  'worklet';
  if (cents === null) return '';
  const padded = String(Math.abs(cents)).padStart(3, '0');
  const whole = padded.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${cents < 0 ? '-' : ''}${whole},${padded.slice(-2)}`;
}

type TextInputRef = ComponentRef<typeof TextInput>;

function showAmount(display: AnimatedRef<TextInputRef>, cents: number | null) {
  'worklet';
  const text = formatCents(cents);
  // The display is read-only, so its native edit count is always zero.
  dispatchCommand(display, 'setTextAndSelection', [0, text, text.length, text.length]);
}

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
      maxValue,
    },
    ref
  ) {
    const { colors } = useAppTheme();
    const field = useFloatingInputProps();
    const cents = toCentsNullable(value);
    // Keep separators and zero padding out of the native edit buffer. Each
    // keystroke adds or deletes exactly one digit, even across thousands.
    const digits = cents === null ? '' : String(Math.abs(cents));

    const display = useAnimatedRef<TextInputRef>();
    const formatted = formatCents(cents);
    const [initialValue] = useState(formatted);
    const lastEdit = useRef(cents);
    const maxCents = maxValue === undefined ? DEFAULT_MAX_CENTS : toCents(maxValue);
    const limit = useDerivedValue(() => maxCents, [maxCents]);

    const paintEdit = useEvent<TextInputChangeEvent>(
      event => {
        'worklet';
        const next = parseCents(event.text, limit.get());
        if (next !== undefined) showAmount(display, next);
      },
      ['onChange']
    );

    function handleChange(text: string) {
      if (!editable) return;
      const next = parseCents(text, maxCents);
      if (next === undefined) return;
      lastEdit.current = next;
      onValueChange(next === null ? null : fromCents(next));
    }

    function handleClear() {
      if (!editable) return;
      lastEdit.current = null;
      if (!WEB) scheduleOnUI(showAmount, display, null);
      onValueChange(null);
    }

    // A controlled echo can arrive after a newer key has already painted.
    // Reconcile only external changes (prefill, currency switch, reset).
    useLayoutEffect(() => {
      if (WEB || lastEdit.current === cents) return;
      lastEdit.current = cents;
      scheduleOnUI(showAmount, display, cents);
    }, [cents, display]);

    return (
      <FloatingInput
        {...field}
        ref={ref}
        label={label}
        accessibilityLabel={accessibilityLabel ?? `${label} (${currencySymbol})`}
        left={
          <Text accessible={false} style={[theme.typography.body, { color: colors.textSecondary }]}>
            {currencySymbol}
          </Text>
        }
        value={digits}
        accessibilityValue={{ text: formatted }}
        display={{
          ref: display,
          initialValue: WEB ? formatted : initialValue,
          onClear: handleClear,
        }}
        onChange={WEB || !editable ? undefined : paintEdit}
        selection={{ start: digits.length, end: digits.length }}
        onChangeText={handleChange}
        keyboardType="number-pad"
        importantForAutofill="no"
        editable={editable}
        clearable={editable}
        error={error}
        style={style}
        inputStyle={[field.inputStyle, styles.amount]}
      />
    );
  })
);

const styles = StyleSheet.create({
  amount: {
    textAlign: 'right',
    paddingRight: theme.spacing.xs,
    fontVariant: ['tabular-nums'],
  },
});
