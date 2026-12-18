import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { ProductNameField } from '@/components/shared/ProductNameField';
import { QuantityField } from '@/components/shared/QuantityField';
import { CurrencyFields } from '@/components/shared/CurrencyFields';
import { useBCV } from '@/store/bcvStore';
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

export function ProductForm({
  isSubmitting = false,
  onSubmit,
  supermarket,
  initialData,
  submitRef,
  hideSubmitButton = false,
}: ProductFormProps) {
  const { rate: exchangeRate } = useBCV();
  const activeRate = exchangeRate?.usdRate ?? 0;

  const [name, setName] = useState(initialData?.name ?? '');
  const [quantity, setQuantity] = useState(initialData?.quantity ?? 1);
  const [bsPrice, setBsPrice] = useState<number | null>(initialData?.priceBs ?? null);
  const [usdPrice, setUsdPrice] = useState<number | null>(initialData?.priceUsd ?? null);
  const [currency, setCurrency] = useState<'BS' | 'USD'>('BS');
  const [errors, setErrors] = useState<Record<string, string>>({});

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

  const buttonTitle = initialData ? 'Guardar cambios' : 'Agregar Producto';

  return (
    <View style={styles.container}>
      <ProductNameField
        value={name}
        onChangeText={text => {
          setName(text);
          clearFieldError('name');
        }}
        disabled={isSubmitting}
        error={errors.name}
      />

      <QuantityField
        value={quantity}
        onValueChange={setQuantity}
        max={9999}
        disabled={isSubmitting}
      />
      <CurrencyFields
        kind="price"
        currency={currency}
        onCurrencyChange={setCurrency}
        bs={bsPrice}
        usd={usdPrice}
        onAmountsChange={(bs, usd) => {
          setBsPrice(bs);
          setUsdPrice(usd);
          clearFieldError('price');
        }}
        quantity={quantity}
        exchangeRate={activeRate}
        disabled={isSubmitting}
        error={errors.price}
      />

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
  buttonContainer: {
    marginTop: 8,
    paddingBottom: 24,
  },
  footerSpacer: {
    height: 96,
  },
});
