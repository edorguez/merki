import { createStyleSheet } from '@/styles/createStyleSheet';
import { useState, useEffect } from 'react';
import { View, Text } from 'react-native';
import { Image } from 'expo-image';
import { useAppTheme } from '@/styles/theme';
import { formatBs, formatUsd } from '@/utils/currency';
import { BottomSheetModal } from './BottomSheetModal';
import { CartEntryActions } from './CartEntryActions';
import { QuantityField } from './QuantityField';

interface ProductScanResultModalProps {
  isVisible: boolean;
  onClose: () => void;
  productName: string;
  priceBs: number;
  priceUsd: number;
  imageUri: string;
  imageAspectRatio: number;
  onAddToCart: (quantity: number) => void | Promise<void>;
}

export function ProductScanResultModal({
  isVisible,
  onClose,
  productName,
  priceBs,
  priceUsd,
  imageUri,
  imageAspectRatio,
  onAddToCart,
}: ProductScanResultModalProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (isVisible) setQuantity(1);
  }, [isVisible]);

  const handleAdd = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onAddToCart(quantity);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheetModal
      open={isVisible}
      onClose={onClose}
      title="Producto detectado"
      dismissible={!busy}
      showClose={!busy}
      snapPoints={[]}
      footer={
        <CartEntryActions
          secondary="Reintentar"
          busy={busy}
          onClose={onClose}
          onSubmit={handleAdd}
        />
      }
    >
      <View style={styles.content}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={[styles.preview, { aspectRatio: imageAspectRatio }]}
            contentFit="contain"
            cachePolicy="none"
            accessibilityLabel="Etiqueta escaneada"
          />
        ) : null}
        <Text style={styles.name}>{productName}</Text>
        <View style={styles.prices}>
          <Text style={styles.bs}>{formatBs(priceBs)}</Text>
          <Text style={styles.usd}>{formatUsd(priceUsd)}</Text>
        </View>
        <QuantityField value={quantity} onValueChange={setQuantity} disabled={busy} />
      </View>
    </BottomSheetModal>
  );
}

const getStyles = createStyleSheet(theme => ({
  content: { gap: theme.spacing.md, paddingVertical: theme.spacing.xs },
  preview: { width: '100%', borderRadius: theme.borderRadius.xl },
  name: { ...theme.typography.title, color: theme.colors.pepper },
  prices: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  bs: { ...theme.typography.display, color: theme.colors.primaryText },
  usd: { ...theme.typography.action, color: theme.colors.onSurface },
}));
