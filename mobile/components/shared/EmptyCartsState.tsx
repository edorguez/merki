import { StyleSheet, Text } from 'react-native';
import { Button } from '@/components/Button';
import { Card } from '@/components/kit/ui/card';
import { Icon } from '@/components/shared/Icon';
import { Skeleton } from '@/components/shared/Skeleton';
import { createCardStyles } from '@/styles/cards';
import { theme } from '@/styles/theme';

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
  if (loading) return <Skeleton height={theme.spacing.xxl * 3} radius={theme.borderRadius.xl} />;
  const title = failed
    ? 'No pudimos cargar los carritos'
    : isOffline
      ? 'No hay carritos guardados en este dispositivo'
      : 'Aún no tienes carritos';
  return (
    <Card style={styles.card} gap={theme.spacing.sm}>
      <Icon
        name={failed ? 'warning' : 'shopping-cart'}
        size={theme.iconSize.xl}
        color={failed ? theme.colors.secondaryText : theme.colors.primaryPressed}
      />
      <Text style={styles.title}>{title}</Text>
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
const styles = StyleSheet.create({
  card: createCardStyles(theme).base,
  title: {
    fontSize: theme.typography.fontSize.md,
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.pepper,
  },
  hint: { fontSize: theme.typography.fontSize.sm, color: theme.colors.graphite },
});
