import { Platform, Text, View } from 'react-native';
import { ConfirmActionSheet } from '@/components/shared/ConfirmActionSheet';
import { alpha } from '@/lib/kit';
import { useAppTheme } from '@/styles/theme';

interface DeleteAccountModalProps {
  isVisible: boolean;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

const WARNINGS = [
  'Se eliminarán tus carritos, historial y datos personales.',
  // Premium is not part of the iOS app (no In-App Purchase).
  ...(Platform.OS === 'ios' ? [] : ['Perderás cualquier suscripción Premium activa.']),
  'Esta acción es permanente y no se puede deshacer.',
];

export function DeleteAccountModal({
  isVisible,
  isDeleting,
  onClose,
  onConfirm,
}: DeleteAccountModalProps) {
  const { colors, spacing, borderRadius, typography } = useAppTheme();

  return (
    <ConfirmActionSheet
      open={isVisible}
      onClose={onClose}
      title="¿Eliminar tu cuenta?"
      tone="danger"
      slideLabel="Desliza para eliminar"
      confirmedLabel="Cuenta eliminada"
      isSubmitting={isDeleting}
      onConfirm={onConfirm}
    >
      <View
        style={{
          backgroundColor: alpha(colors.error, 0.08),
          borderRadius: borderRadius.lg,
          padding: spacing.md,
          gap: spacing.xs,
        }}
      >
        {WARNINGS.map(warning => (
          <Text key={warning} style={{ color: colors.text, ...typography.body }}>
            {'• ' + warning}
          </Text>
        ))}
      </View>
    </ConfirmActionSheet>
  );
}
