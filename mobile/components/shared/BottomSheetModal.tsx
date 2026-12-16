import { BottomSheet, type SnapPoint } from '@/components/kit/ui/bottom-sheet';
import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const FULL_SCREEN_SNAP_POINTS: SnapPoint[] = ['100%'];

export interface BottomSheetModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  headerRight?: ReactNode;
  snapPoints?: SnapPoint[];
  initialSnap?: number;
  dismissible?: boolean;
  showClose?: boolean;
  scrollable?: boolean;
  avoidKeyboard?: boolean;
}

export function BottomSheetModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  headerRight,
  snapPoints = FULL_SCREEN_SNAP_POINTS,
  initialSnap,
  dismissible = true,
  showClose = true,
  scrollable = true,
  avoidKeyboard = true,
}: BottomSheetModalProps) {
  const { top, bottom } = useSafeAreaInsets();

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={footer}
      headerRight={headerRight}
      snapPoints={snapPoints}
      initialSnap={initialSnap}
      dismissible={dismissible}
      showClose={dismissible && showClose}
      topInset={top}
      bottomInset={bottom}
      scrollable={scrollable}
      avoidKeyboard={avoidKeyboard}
    >
      {children}
    </BottomSheet>
  );
}
