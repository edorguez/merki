import { Card, CardDescription } from '../kit/ui/card';
import { Badge } from '../kit/ui/badge';
import { Button } from '../Button';
import { useAppTheme } from '@/styles/theme';
import { AnimatedAmount } from '../shared/AnimatedAmount';
interface PremiumActiveCardProps {
  premiumUntil?: string | null;
  loading?: boolean;
  onUpgradePress?: () => void;
}

function getDaysRemaining(premiumUntil: string): number {
  const expiry = new Date(premiumUntil);
  const now = new Date();
  const diff = expiry.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

function formatDate(premiumUntil: string): string {
  const d = new Date(premiumUntil);
  return d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function PremiumActiveCard({
  premiumUntil,
  onUpgradePress,
  loading,
}: PremiumActiveCardProps) {
  const theme = useAppTheme();

  if (!premiumUntil) {
    return null;
  }

  const days = getDaysRemaining(premiumUntil);
  const expires = formatDate(premiumUntil);

  return (
    <Card padding={theme.spacing.md} gap={theme.spacing.sm} variant="outline">
      <Badge tone="success">Premium activo</Badge>
      <AnimatedAmount style={{ fontSize: theme.typography.fontSize.md, fontWeight: '600' }}>
        {'Te quedan ' + days + (days === 1 ? ' día' : ' días') + ' de Premium'}
      </AnimatedAmount>
      <CardDescription>Tu suscripción vence el {expires}</CardDescription>
      <Button title="Extender premium" onPress={onUpgradePress} isLoading={loading} fullWidth />
    </Card>
  );
}
