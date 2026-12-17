import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { SlideToConfirm, type SlideToConfirmHandle } from '@/components/kit/ui/slide-to-confirm';
import { BottomSheetModal } from '@/components/shared/BottomSheetModal';
import { Icon } from '@/components/shared/Icon';
import { theme } from '@/styles/theme';
import { formatBs, formatUsd } from '@/utils/currency';

const { colors, spacing, typography, borderRadius, iconSize } = theme;
const AUTO_SNAP_POINTS: never[] = [];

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
  const sliderRef = useRef<SlideToConfirmHandle>(null);

  useEffect(() => {
    if (open) {
      sliderRef.current?.reset();
    }
  }, [open]);

  const countLabel = productCount === 1 ? '1 producto' : `${productCount} productos`;

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="¿Completar carrito?"
      snapPoints={AUTO_SNAP_POINTS}
      scrollable={false}
      avoidKeyboard={false}
      dismissible={!isSubmitting}
    >
      <View style={styles.content}>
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

        <SlideToConfirm
          ref={sliderRef}
          label="Desliza para completar"
          confirmedLabel="¡Carrito completado!"
          accent={colors.primary}
          disabled={isSubmitting}
          onConfirm={onConfirm}
        />

        <Button
          title="Cancelar"
          variant="ghost"
          fullWidth
          disabled={isSubmitting}
          onPress={onClose}
        />
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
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
  metaText: {
    flex: 1,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
    color: colors.graphite,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  totalBs: {
    fontVariant: ['tabular-nums'],
    fontSize: 18,
    fontWeight: typography.fontWeight.bold,
    color: colors.pepper,
  },
  totalUsd: {
    fontVariant: ['tabular-nums'],
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
    color: colors.onSurfaceVariant,
  },
});
