import { createStyleSheet } from '@/styles/createStyleSheet';
import { Text } from 'react-native';
import { Button } from '@/components/Button';
import { Card, CardTitle } from '@/components/kit/ui/card';
import { Icon } from '@/components/shared/Icon';
import { CartsPlaceholder } from '@/components/shared/LoadingPlaceholders';
import { useAppTheme } from '@/styles/theme';

interface EmptyCartsStateProps {
  loading: boolean;
  isOffline: boolean;
  failed: boolean;
  onRetry: () => void;
  onGoHome?: () => void;
}

export function EmptyCartsState({
  loading,
  isOffline,
  failed,
  onRetry,
  onGoHome,
}: EmptyCartsStateProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  if (loading) return <CartsPlaceholder />;
  const title = failed
    ? 'No pudimos cargar los carritos'
    : isOffline
      ? 'No hay carritos guardados en este dispositivo'
      : 'Aún no tienes carritos';
  return (
    <Card padding={theme.spacing.md} gap={theme.spacing.sm}>
      <Icon
        name={failed ? 'warning' : 'shopping-cart'}
        size={theme.iconSize.xl}
        color={failed ? theme.colors.secondaryText : theme.colors.primaryPressed}
      />
      <CardTitle>{title}</CardTitle>
      {failed ? (
        <Button title="Reintentar" onPress={onRetry} variant="outline" />
      ) : onGoHome ? (
        <Button title="Ir a Inicio" onPress={onGoHome} />
      ) : (
        <Text style={styles.hint}>Crea un carrito con el formulario de arriba.</Text>
      )}
    </Card>
  );
}

const getStyles = createStyleSheet(theme => ({
  hint: { ...theme.typography.body, color: theme.colors.graphite },
}));
