import { useState, useEffect } from 'react';
import { Platform, Text, View } from 'react-native';
import { Dialog } from '../kit/ui/dialog';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { useFloatingInputProps } from '@/styles/inputs';
import { useAppTheme } from '@/styles/theme';
const CONFIRM_PHRASE = 'eliminar';

interface DeleteAccountModalProps {
  isVisible: boolean;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const WARNINGS = [
  'Tu cuenta y todos tus datos personales se eliminarán de forma permanente.',
  // Premium is not part of the iOS app (no In-App Purchase).
  ...(Platform.OS === 'ios'
    ? ['Perderás tu historial y todos tus datos.']
    : ['Perderás tu suscripción Premium y su historial.']),
  'Esta acción es irreversible y no podrás recuperar tu cuenta.',
];

export function DeleteAccountModal({
  isVisible,
  isDeleting,
  onClose,
  onConfirm,
}: DeleteAccountModalProps) {
  const floatingInputProps = useFloatingInputProps();

  const theme = useAppTheme();

  const [phrase, setPhrase] = useState('');

  useEffect(() => {
    if (isVisible) {
      setPhrase('');
    }
  }, [isVisible]);

  const confirmed = phrase.trim() === CONFIRM_PHRASE;

  return (
    <Dialog
      open={isVisible}
      title="Eliminar cuenta"
      tone="danger"
      loading={isDeleting}
      dismissible={!isDeleting}
      description="Tu cuenta será eliminada de forma permanente e irreversible. Se eliminará toda tu información y dejarás de tener acceso a tu cuenta. Esta acción no se puede deshacer."
      onOpenChange={open => {
        if (!open && !isDeleting) onClose();
      }}
      actions={[
        { label: 'Cancelar', role: 'cancel', disabled: isDeleting },
        {
          label: 'Eliminar',
          role: 'destructive',
          disabled: !confirmed || isDeleting,
          onPress: () => {
            if (!confirmed || isDeleting) return false;
            onConfirm();
            return false;
          },
        },
      ]}
    >
      <View style={{ gap: theme.spacing.sm }}>
        {WARNINGS.map(warning => (
          <Text key={warning} style={{ color: theme.colors.text, ...theme.typography.body }}>
            {'• ' + warning}
          </Text>
        ))}
        <FloatingInput
          {...floatingInputProps}
          label={'Escribe "eliminar" para confirmar'}
          floatingLabel={false}
          value={phrase}
          onChangeText={setPhrase}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isDeleting}
        />
      </View>
    </Dialog>
  );
}
