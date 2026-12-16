import { View } from 'react-native';
import { PriceConversionCard } from '@/components/cart/PriceConversionCard';
import { SegmentedControl } from '@/components/kit/ui/segmented-control';
import { CurrencyAmountInput } from '@/components/shared/CurrencyAmountInput';
import { useAppTheme } from '@/styles/theme';
import { roundCurrency } from '@/utils/priceUtils';

const CURRENCY_OPTIONS = [
  { value: 'BS', label: 'Bolívares (Bs)' },
  { value: 'USD', label: 'USD ($)' },
];

type Currency = 'BS' | 'USD';

interface CurrencyFieldsProps {
  kind: 'price' | 'budget';
  currency: Currency;
  onCurrencyChange: (currency: Currency) => void;
  bs: number | null;
  usd: number | null;
  onAmountsChange: (bs: number | null, usd: number | null) => void;
  quantity?: number;
  exchangeRate: number;
  disabled?: boolean;
  error?: string;
}

export function CurrencyFields({
  kind,
  currency,
  onCurrencyChange,
  bs,
  usd,
  onAmountsChange,
  quantity = 1,
  exchangeRate,
  disabled,
  error,
}: CurrencyFieldsProps) {
  const theme = useAppTheme();
  const isBs = currency === 'BS';
  const isPrice = kind === 'price';
  const name = isPrice ? 'Precio' : 'Presupuesto';

  const handleChange = (value: number | null) => {
    if (isBs) {
      onAmountsChange(
        value,
        value != null && exchangeRate > 0 ? roundCurrency(value / exchangeRate) : null
      );
    } else {
      onAmountsChange(
        value != null && exchangeRate > 0 ? roundCurrency(value * exchangeRate) : null,
        value
      );
    }
  };

  return (
    <View style={{ gap: theme.spacing.fieldGap }}>
      <SegmentedControl
        variant="outline"
        accent={theme.colors.primary}
        fullWidth
        accessibilityLabel={isPrice ? 'Moneda del precio' : 'Moneda del presupuesto'}
        disabled={disabled}
        options={CURRENCY_OPTIONS}
        value={currency}
        onValueChange={next => {
          if (next === 'BS' || next === 'USD') onCurrencyChange(next);
        }}
      />
      <CurrencyAmountInput
        label={isPrice ? 'Precio unitario' : name}
        currencySymbol={isBs ? 'Bs.' : '$'}
        accessibilityLabel={name + (isBs ? ' en Bolívares (Bs)' : ' en Dólares ($)')}
        value={isBs ? bs : usd}
        onValueChange={handleChange}
        editable={!disabled}
        error={error}
      />
      <PriceConversionCard
        sourceCurrency={currency}
        unitBs={bs}
        unitUsd={usd}
        quantity={quantity}
        exchangeRate={exchangeRate}
      />
    </View>
  );
}
