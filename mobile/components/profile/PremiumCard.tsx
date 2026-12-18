import { Card, CardTitle, CardDescription } from '../kit/ui/card';
import { Badge } from '../kit/ui/badge';
import { Button } from '../Button';
import { useAppTheme } from '@/styles/theme';
import { PremiumBenefits } from '@/components/premium/PremiumBenefits';

interface PremiumCardProps {
  loading?: boolean;
  onUpgradePress?: () => void;
}

export function PremiumCard({ onUpgradePress, loading }: PremiumCardProps) {
  const { colors, spacing } = useAppTheme();
  return (
    <Card
      padding={spacing.md}
      gap={spacing.sm}
      style={{ backgroundColor: colors.primaryContainer, borderColor: colors.primary + '33' }}
    >
      <Badge color={colors.onPrimaryContainer}>Premium</Badge>
      <CardTitle>¿Cansado de ver publicidad?</CardTitle>
      <CardDescription style={{ color: colors.onPrimaryContainer }}>
        Concéntrate en tu lista, no en la publicidad.
      </CardDescription>
      <PremiumBenefits />
      <Button title="Hazte Premium" onPress={onUpgradePress} isLoading={loading} fullWidth />
    </Card>
  );
}
