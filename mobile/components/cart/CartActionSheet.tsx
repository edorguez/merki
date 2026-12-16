import { ActionSheet, type ActionSheetAction } from '@/components/kit/ui/action-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface CartActionSheetProps {
  open: boolean;
  title: string;
  actions: ActionSheetAction[];
  onClose: () => void;
}

export function CartActionSheet({ open, title, actions, onClose }: CartActionSheetProps) {
  const { bottom } = useSafeAreaInsets();

  return (
    <ActionSheet
      open={open}
      onOpenChange={isOpen => {
        if (!isOpen) onClose();
      }}
      onCancel={onClose}
      title={title}
      variant="list"
      cancelLabel="Cancelar"
      bottomInset={bottom}
      actions={actions}
    />
  );
}
