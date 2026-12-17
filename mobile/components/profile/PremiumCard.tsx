import { Card, CardTitle, CardDescription } from '../kit/ui/card';
import { Badge } from '../kit/ui/badge';
import { Button } from '../Button';
import { useAppTheme } from '@/styles/theme';
import { View, Text } from 'react-native';
import { Icon } from '../shared/Icon';
interface PremiumCardProps {
  loading?: boolean;
  onUpgradePress?: () => void;
}

interface PremiumFeature {
  variant: 'check' | 'chip';
  icon: string;
  label: string;
}

const premiumFeatures: PremiumFeature[] = [
  { variant: 'check', icon: 'check-circle', label: 'Sin publicidad en la app' },
  { variant: 'chip', icon: 'stars', label: 'Acceso a futuras funciones' },
];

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
      {premiumFeatures.map(feature => (
        <View
          key={feature.label}
          style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}
        >
          <Icon name={feature.icon} size={18} color={colors.onPrimaryContainer} />
          <Text style={{ color: colors.onPrimaryContainer, fontSize: 14, lineHeight: 20, flex: 1 }}>
            {feature.label}
          </Text>
        </View>
      ))}
      <Button title="Hazte Premium" onPress={onUpgradePress} isLoading={loading} fullWidth />
    </Card>
  );
}
