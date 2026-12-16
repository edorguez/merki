import { Card, CardTitle, CardDescription } from '../kit/ui/card';
import { Badge } from '../kit/ui/badge';
import { Button } from '../Button';
import { useAppTheme } from '@/styles/theme';
import { Platform } from 'react-native';
interface AnonymousPromptCardProps {
  onLoginPress?: () => void;
}

const benefits = [
  'Sincroniza tu historial entre dispositivos',
  // Premium is not part of the iOS app (no In-App Purchase).
  ...(Platform.OS === 'ios' ? [] : ['Accede a funciones Premium']),
];

export function AnonymousPromptCard({ onLoginPress }: AnonymousPromptCardProps) {
  const theme = useAppTheme();
  return (
    <Card padding={theme.spacing.md} gap={theme.spacing.sm} variant="outline">
      <Badge tone="accent">Cuenta</Badge>
      <CardTitle>Crea tu cuenta</CardTitle>
      {benefits.map(text => (
        <CardDescription key={text}>{text}</CardDescription>
      ))}
      <Button title="Registrarse" onPress={onLoginPress} fullWidth />
    </Card>
  );
}
