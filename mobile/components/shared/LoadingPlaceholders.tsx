import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card } from '@/components/kit/ui/card';
import { Skeleton } from '@/components/kit/ui/skeleton';
import { theme } from '@/styles/theme';

const { spacing, borderRadius, typography } = theme;

// Announce each loading region once. ExpoKit hides the individual shapes.
function LoadingRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
    >
      <Skeleton.Group style={styles.group}>{children}</Skeleton.Group>
    </View>
  );
}

export function RatePlaceholder() {
  return (
    <LoadingRegion label="Cargando tasa BCV">
      <View style={styles.row}>
        <Skeleton height={typography.body.lineHeight} radius="full" width="32%" />
        <Skeleton height={typography.caption.fontSize} width="40%" />
      </View>
      <Skeleton
        height={typography.title.lineHeight + typography.label.lineHeight + spacing.md}
        radius={borderRadius.lg}
      />
    </LoadingRegion>
  );
}

export function CreateCartPlaceholder() {
  return (
    <LoadingRegion label="Cargando formulario del carrito">
      <Skeleton height={spacing.xxl} radius={borderRadius.md} />
      <Skeleton height={spacing.xxl} radius={borderRadius.md} />
      <Skeleton height={spacing.xxl} radius="full" />
    </LoadingRegion>
  );
}

function CartSummaryPlaceholder() {
  return (
    <Card padding={spacing.md} gap={spacing.sm}>
      <View style={styles.row}>
        <Skeleton width="52%" height={typography.title.fontSize} />
        <Skeleton width="28%" height={typography.body.lineHeight} radius="full" />
      </View>
      <Skeleton.Text lines={2} lastLineWidth="65%" />
    </Card>
  );
}

export function CartsPlaceholder() {
  return (
    <LoadingRegion label="Cargando carritos">
      <CartSummaryPlaceholder />
    </LoadingRegion>
  );
}

export function CartDetailPlaceholder() {
  return (
    <LoadingRegion label="Cargando carrito">
      <CartSummaryPlaceholder />
      <Card>
        <Skeleton width="40%" height={typography.title.fontSize} />
        <Skeleton height={typography.display.lineHeight} width="65%" />
        <Skeleton height={spacing.xs} radius="full" />
      </Card>
      <Skeleton.List rows={2} avatarShape="rounded" avatarSize={theme.sizes.cartProductTile} />
    </LoadingRegion>
  );
}

export function PaymentAmountPlaceholder() {
  return (
    <LoadingRegion label="Cargando monto en bolívares">
      <Skeleton width={spacing.xxl * 3} height={typography.display.lineHeight} />
    </LoadingRegion>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
