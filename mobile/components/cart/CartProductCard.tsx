import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/kit/ui/card';
import { Stepper } from '@/components/kit/ui/stepper';
import { Icon } from '@/components/shared/Icon';
import type { CartProduct } from '@/store/cartStore';
import { theme } from '@/styles/theme';
import { formatBs, formatUsd } from '@/utils/currency';

interface CartProductCardProps extends Pick<
  CartProduct,
  'id' | 'name' | 'priceBs' | 'priceUsd' | 'quantity'
> {
  index: number;
  removing?: boolean;
  onRemove: (productId: string) => void;
  onMenuPress: (productId: string) => void;
  onQuantityChange: (productId: string, quantity: number) => void;
}

const groceries = ['🍎', '🥑', '🥕', '🍌', '🥦', '🍞', '🍇', '🥛', '🍍', '🍓', '🥚', '🧀'];

export const CartProductCard = memo(function CartProductCard({
  id,
  index,
  removing,
  onRemove,
  name,
  priceBs,
  priceUsd,
  quantity,
  onMenuPress,
  onQuantityChange,
}: CartProductCardProps) {
  const openMenu = useCallback(() => onMenuPress(id), [id, onMenuPress]);
  const changeQuantity = useCallback(
    (next: number) => {
      if (next === 0) return onRemove(id);
      onQuantityChange(id, next);
    },
    [id, onQuantityChange, onRemove]
  );

  return (
    <Card variant="outline" padding={theme.spacing.xs} style={styles.card}>
      <View style={styles.row}>
        <View
          style={styles.tile}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text allowFontScaling={false} style={styles.emoji}>
            {groceries[index % groceries.length]}
          </Text>
        </View>
        <View style={styles.details}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.bs}>{formatBs(priceBs)}</Text>
          <Text style={styles.usd}>{formatUsd(priceUsd)}</Text>
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Opciones de ${name}`}
            disabled={removing}
            onPress={openMenu}
            hitSlop={menuHitSlop}
            style={styles.menu}
          >
            <Icon
              name="more-horiz"
              size={theme.iconSize.md}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>
          <Stepper
            accessibilityLabel={`Cantidad de ${name}`}
            variant="cart"
            size="sm"
            accent={theme.colors.surfaceContainer}
            iconColor={theme.colors.onSurface}
            valueStyle={styles.quantity}
            value={quantity}
            disabled={removing}
            min={0}
            max={9999}
            repeat={false}
            onValueChange={changeQuantity}
          />
        </View>
      </View>
    </Card>
  );
});

const { colors, spacing, sizes, typography } = theme;
// Grow inward from the right edge, using only the gap above the stepper.
const menuHitSlop = { left: spacing.sm, top: spacing.xs, bottom: spacing.xxs, right: 0 };

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceContainerLowest,
    borderColor: colors.stoneSurface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  tile: {
    width: sizes.cartProductTile,
    height: sizes.cartProductTile,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: sizes.cartProductTile / 2 },
  details: { flex: 1, minWidth: 0, gap: spacing.xxs },
  name: {
    color: colors.onSurface,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
  },
  bs: {
    fontSize: typography.fontSize.xxs,
    fontWeight: typography.fontWeight.medium,
    color: colors.onSurface,
  },
  usd: { fontSize: typography.fontSize.xxs, color: colors.onSurface, opacity: 0.8 },
  actions: {
    alignItems: 'flex-end',
    top: -spacing.xxs,
    paddingTop: menuHitSlop.top,
    gap: menuHitSlop.bottom,
  },
  // Match the width of the small stepper's trailing button as the quantity grows.
  menu: {
    width: spacing.xl,
    height: spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quantity: { color: colors.onSurface, fontSize: typography.fontSize.xs },
});
