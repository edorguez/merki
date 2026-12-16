import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { StyleSheet, Text, type TextInput, View } from 'react-native';
import { Button } from '@/components/Button';
import { PriceConversionCard } from '@/components/cart/PriceConversionCard';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { SegmentedControl } from '@/components/kit/ui/segmented-control';
import { Stepper } from '@/components/kit/ui/stepper';
import { CurrencyAmountInput } from '@/components/shared/CurrencyAmountInput';
import { Icon } from '@/components/shared/Icon';
import { useBCV } from '@/store/bcvStore';
import { floatingInputProps } from '@/styles/inputs';
import { useAppTheme } from '@/styles/theme';
import { roundCurrency } from '@/utils/priceUtils';

export interface ProductFormValues {
  name: string;
  priceBs: number;
  priceUsd: number;
  priceBcv: number;
  quantity: number;
  supermarket: string;
}

export interface ProductFormInitialData {
  name: string;
  priceBs: number;
  priceUsd: number;
  quantity: number;
  supermarket: string;
}

export interface ProductFormProps {
  isSubmitting?: boolean;
  onSubmit: (product: ProductFormValues) => void;
  supermarket: string;
  initialData?: ProductFormInitialData;
  submitRef?: MutableRefObject<(() => void) | null>;
  hideSubmitButton?: boolean;
}

const CURRENCY_OPTIONS = [
  { value: 'BS', label: 'Bolívares (Bs)' },
  { value: 'USD', label: 'USD ($)' },
];

export function ProductForm({
  isSubmitting = false,
  onSubmit,
  supermarket,
  initialData,
  submitRef,
  hideSubmitButton = false,
}: ProductFormProps) {
  const theme = useAppTheme();
  const { rate: exchangeRate } = useBCV();
  const activeRate = exchangeRate?.usdRate ?? 0;

  const [name, setName] = useState(initialData?.name ?? '');
  const [quantity, setQuantity] = useState(initialData?.quantity ?? 1);
  const [bsPrice, setBsPrice] = useState<number | null>(initialData?.priceBs ?? null);
  const [usdPrice, setUsdPrice] = useState<number | null>(initialData?.priceUsd ?? null);
  const [currency, setCurrency] = useState<'BS' | 'USD'>('BS');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const amountInputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name);
      setQuantity(initialData.quantity);
      setBsPrice(initialData.priceBs);
      setUsdPrice(initialData.priceUsd);
      setCurrency('BS');
      setErrors({});
    }
  }, [initialData]);

  const clearFieldError = useCallback((field: string) => {
    setErrors(prev => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const handleAmountChange = useCallback(
    (value: number | null) => {
      if (currency === 'BS') {
        setBsPrice(value);
        setUsdPrice(value != null && activeRate > 0 ? roundCurrency(value / activeRate) : null);
      } else {
        setUsdPrice(value);
        setBsPrice(value != null && activeRate > 0 ? roundCurrency(value * activeRate) : null);
      }
      clearFieldError('price');
    },
    [currency, activeRate, clearFieldError]
  );

  const handleCurrencyChange = useCallback((next: string) => {
    if (next === 'BS' || next === 'USD') {
      setCurrency(next);
    }
  }, []);

  const handleSubmit = useCallback(() => {
    const newErrors: Record<string, string> = {};

    if (!exchangeRate || activeRate <= 0) {
      newErrors.price = 'Tasa de cambio no disponible. Verifica tu conexión.';
      setErrors(newErrors);
      return;
    }

    if (!name.trim()) {
      newErrors.name = 'El nombre del producto es requerido';
    } else if (name.trim().length > 100) {
      newErrors.name = 'El nombre no puede exceder 100 caracteres';
    }

    const activeValue = currency === 'BS' ? (bsPrice ?? 0) : (usdPrice ?? 0);
    if (activeValue <= 0) {
      newErrors.price = 'Ingresa un precio válido mayor a 0';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    let finalBs = bsPrice ?? 0;
    let finalUsd = usdPrice ?? 0;

    if (finalBs <= 0 && finalUsd > 0 && activeRate > 0) {
      finalBs = roundCurrency(finalUsd * activeRate);
    } else if (finalUsd <= 0 && finalBs > 0 && activeRate > 0) {
      finalUsd = roundCurrency(finalBs / activeRate);
    }

    onSubmit({
      name: name.trim(),
      priceBs: roundCurrency(finalBs),
      priceUsd: roundCurrency(finalUsd),
      priceBcv: activeRate,
      quantity,
      supermarket,
    });

    if (!initialData) {
      setName('');
      setQuantity(1);
      setBsPrice(null);
      setUsdPrice(null);
      setCurrency('BS');
      setErrors({});
    }
  }, [
    exchangeRate,
    activeRate,
    name,
    currency,
    bsPrice,
    usdPrice,
    onSubmit,
    quantity,
    supermarket,
    initialData,
  ]);

  useEffect(() => {
    if (!submitRef) return;
    submitRef.current = handleSubmit;
    return () => {
      submitRef.current = null;
    };
  }, [submitRef, handleSubmit]);

  const isBs = currency === 'BS';
  const activeAmount = isBs ? bsPrice : usdPrice;
  const buttonTitle = initialData ? 'Guardar cambios' : 'Agregar Producto';

  return (
    <View style={styles.container}>
      <FloatingInput
        {...floatingInputProps}
        label="Nombre del producto"
        placeholder="Ej. Harina Pan"
        value={name}
        onChangeText={text => {
          setName(text);
          clearFieldError('name');
        }}
        maxLength={100}
        clearable
        editable={!isSubmitting}
        error={errors.name}
        left={<Icon name="shopping-bag" size={18} color={theme.colors.textSecondary} />}
      />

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
          max={9999}
          repeat={false}
          disabled={isSubmitting}
          value={quantity}
          onValueChange={setQuantity}
        />
      </View>

      <View style={styles.priceSection}>
        <SegmentedControl
          variant="outline"
          accent={theme.colors.primary}
          fullWidth
          accessibilityLabel="Moneda del precio"
          disabled={isSubmitting}
          options={CURRENCY_OPTIONS}
          value={currency}
          onValueChange={handleCurrencyChange}
        />

        <CurrencyAmountInput
          ref={amountInputRef}
          label="Precio unitario"
          currencySymbol={isBs ? 'Bs.' : '$'}
          accessibilityLabel={isBs ? 'Precio en Bolívares (Bs)' : 'Precio en Dólares ($)'}
          value={activeAmount}
          onValueChange={handleAmountChange}
          editable={!isSubmitting}
          error={errors.price}
        />

        <PriceConversionCard
          sourceCurrency={currency}
          unitBs={bsPrice}
          unitUsd={usdPrice}
          quantity={quantity}
          exchangeRate={activeRate}
        />
      </View>

      {!hideSubmitButton ? (
        <View style={styles.buttonContainer}>
          <Button
            isLoading={isSubmitting}
            disabled={isSubmitting}
            title={buttonTitle}
            onPress={handleSubmit}
            variant="primary"
            size="lg"
            fullWidth
          />
        </View>
      ) : (
        <View style={styles.footerSpacer} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingTop: 8,
  },
  stepperRow: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  stepperLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperLabel: {
    fontSize: 14,
    fontWeight: '400',
  },
  priceSection: {
    gap: 14,
  },
  buttonContainer: {
    marginTop: 8,
    paddingBottom: 24,
  },
  footerSpacer: {
    height: 96,
  },
});
