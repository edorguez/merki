import { createStyleSheet } from '@/styles/createStyleSheet';
import { Text, View } from 'react-native';
import { ConfirmActionSheet } from '@/components/shared/ConfirmActionSheet';
import { Icon } from '@/components/shared/Icon';
import { theme, useAppTheme } from '@/styles/theme';
import { formatBs, formatUsd } from '@/utils/currency';

const { spacing, typography, borderRadius, iconSize } = theme;

export interface CompleteCartSheetProps {
  open: boolean;
  onClose: () => void;
  supermarket: string;
  productCount: number;
  totalBs: number;
  totalUsd: number;
  isSubmitting?: boolean;
  onConfirm: () => Promise<void>;
}

export function CompleteCartSheet({
  open,
  onClose,
  supermarket,
  productCount,
  totalBs,
  totalUsd,
  isSubmitting = false,
  onConfirm,
}: CompleteCartSheetProps) {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = getStyles(theme);

  const countLabel = productCount === 1 ? '1 producto' : `${productCount} productos`;

  return (
    <ConfirmActionSheet
      open={open}
      onClose={onClose}
      title="¿Completar carrito?"
      slideLabel="Desliza para completar"
      confirmedLabel="¡Carrito completado!"
      tone="primary"
      isSubmitting={isSubmitting}
      onConfirm={onConfirm}
    >
      <View style={styles.summary}>
        <View style={styles.metaRow}>
          <Icon name="store" size={iconSize.sm} color={colors.primaryPressed} />
          <Text style={styles.metaText} numberOfLines={1}>
            {`${supermarket} · ${countLabel}`}
          </Text>
        </View>
        <View style={styles.totalRow}>
          <Text style={styles.totalBs}>{formatBs(totalBs)}</Text>
          <Text style={styles.totalUsd}>{`(${formatUsd(totalUsd)})`}</Text>
        </View>
      </View>
    </ConfirmActionSheet>
  );
}

const getStyles = createStyleSheet(({ colors }) => ({
  summary: {
    backgroundColor: colors.parchmentCard,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metaText: { ...typography.caption, flex: 1, color: colors.graphite },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  totalBs: { ...typography.display, fontVariant: ['tabular-nums'], color: colors.pepper },
  totalUsd: { ...typography.action, fontVariant: ['tabular-nums'], color: colors.onSurfaceVariant },
}));
