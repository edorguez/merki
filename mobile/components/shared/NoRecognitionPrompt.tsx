import { Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { useAppTheme } from '@/styles/theme';

interface NoRecognitionPromptProps {
  onClose: () => void;
  onManualEntry: () => void;
}

export function NoRecognitionPrompt({ onClose, onManualEntry }: NoRecognitionPromptProps) {
  const theme = useAppTheme();

  return (
    <View style={{ gap: theme.spacing.sm, paddingVertical: theme.spacing.md }}>
      <Text style={{ color: theme.colors.onSurface, ...theme.typography.body }}>
        Acerca la cámara hasta que se vean el nombre y el precio sin reflejos.
      </Text>
      <Button title="Reintentar" fullWidth onPress={onClose} />
      <Button title="Ingreso manual" fullWidth variant="outline" onPress={onManualEntry} />
    </View>
  );
}
