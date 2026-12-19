import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/Button';
import { SlideToConfirm, type SlideToConfirmHandle } from '@/components/kit/ui/slide-to-confirm';
import { BottomSheetModal } from '@/components/shared/BottomSheetModal';
import { theme, useAppTheme } from '@/styles/theme';

const { spacing } = theme;
const AUTO_SNAP_POINTS: never[] = [];

export interface ConfirmActionSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  slideLabel: string;
  confirmedLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  isSubmitting?: boolean;
  onConfirm: () => void | Promise<unknown>;
  children?: ReactNode;
}

export function ConfirmActionSheet({
  open,
  onClose,
  title,
  slideLabel,
  confirmedLabel,
  cancelLabel = 'Cancelar',
  tone = 'primary',
  isSubmitting = false,
  onConfirm,
  children,
}: ConfirmActionSheetProps) {
  const { colors } = useAppTheme();
  const sliderRef = useRef<SlideToConfirmHandle>(null);

  useEffect(() => {
    if (open) {
      sliderRef.current?.reset();
    }
  }, [open]);

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={title}
      snapPoints={AUTO_SNAP_POINTS}
      scrollable={false}
      avoidKeyboard={false}
      dismissible={!isSubmitting}
    >
      <View style={styles.content}>
        {children}

        <SlideToConfirm
          ref={sliderRef}
          label={slideLabel}
          confirmedLabel={confirmedLabel}
          accent={tone === 'danger' ? colors.error : colors.primary}
          disabled={isSubmitting}
          onConfirm={onConfirm}
        />

        <Button
          title={cancelLabel}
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
});
