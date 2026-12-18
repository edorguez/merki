import { View, useWindowDimensions } from 'react-native';
import { Button } from '@/components/Button';
import { theme } from '@/styles/theme';

interface CartEntryActionsProps {
  secondary: 'Reintentar' | 'Cancelar';
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
}

export function CartEntryActions({ secondary, busy, onClose, onSubmit }: CartEntryActionsProps) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 380 || fontScale > 1;
  return (
    <View style={{ flexDirection: stacked ? 'column-reverse' : 'row', gap: theme.spacing.xs }}>
      <Button title={secondary} variant="outline" onPress={onClose} disabled={busy} fullWidth />
      <Button
        title="Añadir al carrito"
        isLoading={busy}
        disabled={busy}
        onPress={onSubmit}
        style={stacked ? undefined : { flex: 1 }}
        fullWidth
      />
    </View>
  );
}
