import { useState, useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { ProductNameField } from '@/components/shared/ProductNameField';
import { useBCV } from '@/store/bcvStore';
import { theme } from '@/styles/theme';
import { roundCurrency } from '@/utils/priceUtils';
import { BottomSheetModal } from './BottomSheetModal';
import { CartEntryActions } from './CartEntryActions';
import { CurrencyFields } from './CurrencyFields';
import { QuantityField } from './QuantityField';

interface ManualEntryModalProps {
  prompt?: ReactNode;
  isVisible: boolean;
  onClose: () => void;
  onSubmit: (
    name: string,
    priceBs: number,
    priceUsd: number,
    priceBcv: number,
    quantity: number
  ) => void | Promise<void>;
}

export function ManualEntryModal({ prompt, isVisible, onClose, onSubmit }: ManualEntryModalProps) {
  const { rate: exchangeRate } = useBCV();
  const activeRate = exchangeRate?.usdRate ?? 0;

  const [name, setName] = useState('');
  const [topCurrency, setTopCurrency] = useState<'BS' | 'USD'>('BS');
  const [bsAmount, setBsAmount] = useState<number | null>(null);
  const [usdAmount, setUsdAmount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState<string>();
  const [priceError, setPriceError] = useState<string>();
  const [quantity, setQuantity] = useState(1);

  const isBsEditable = topCurrency === 'BS';
  const handleSubmit = async () => {
    if (busy) return;
    if (!name.trim()) {
      setNameError('El nombre del producto es requerido');
      return;
    }

    if (!exchangeRate || activeRate <= 0) {
      setPriceError('Tasa de cambio no disponible. Verifica tu conexión.');
      return;
    }

    const priceBs = isBsEditable
      ? roundCurrency(bsAmount ?? 0)
      : roundCurrency((usdAmount ?? 0) * activeRate);
    const priceUsd = isBsEditable
      ? roundCurrency((bsAmount ?? 0) / activeRate)
      : roundCurrency(usdAmount ?? 0);

    if (priceBs <= 0 && priceUsd <= 0) {
      setPriceError('Ingresa un precio válido');
      return;
    }

    if (priceBs < 0 || priceUsd < 0) {
      setPriceError('Precio inválido');
      return;
    }

    setBusy(true);
    try {
      await onSubmit(name.trim().slice(0, 100), priceBs, priceUsd, exchangeRate.usdRate, quantity);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (isVisible) {
      setName('');
      setTopCurrency('BS');
      setBsAmount(null);
      setUsdAmount(null);
      setNameError(undefined);
      setPriceError(undefined);
      setQuantity(1);
    }
  }, [isVisible]);

  return (
    <BottomSheetModal
      open={isVisible}
      onClose={onClose}
      dismissible={!busy}
      showClose={!busy}
      title={prompt ? 'Producto no detectado' : 'Ingreso manual'}
      snapPoints={[]}
      footer={
        prompt ? undefined : (
          <CartEntryActions
            secondary="Cancelar"
            busy={busy}
            onClose={onClose}
            onSubmit={handleSubmit}
          />
        )
      }
    >
      {prompt ?? (
        <View style={{ gap: theme.spacing.md, paddingVertical: theme.spacing.xs }}>
          <ProductNameField
            value={name}
            onChangeText={text => {
              setName(text);
              setNameError(undefined);
            }}
            disabled={busy}
            error={nameError}
          />
          <QuantityField value={quantity} onValueChange={setQuantity} disabled={busy} />
          <CurrencyFields
            kind="price"
            currency={topCurrency}
            onCurrencyChange={setTopCurrency}
            bs={bsAmount}
            usd={usdAmount}
            onAmountsChange={(bs, usd) => {
              setBsAmount(bs);
              setUsdAmount(usd);
              setPriceError(undefined);
            }}
            quantity={quantity}
            exchangeRate={activeRate}
            disabled={busy}
            error={priceError}
          />
        </View>
      )}
    </BottomSheetModal>
  );
}
