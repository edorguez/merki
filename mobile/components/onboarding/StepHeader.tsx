import { StyleSheet, Text, View } from 'react-native';
import { theme } from '../../styles/theme';
import { Button as KitButton } from '../kit/ui/button';
import { Progress } from '../kit/ui/progress';
import { Icon } from '../shared/Icon';

interface StepHeaderProps {
  step: number;
  total: number;
  onBack?: () => void;
}

export function StepHeader({ step, total, onBack }: StepHeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.side}>
        {onBack && (
          <KitButton variant="ghost" size="icon" accessibilityLabel="Volver" onPress={onBack}>
            <Icon name="arrow-back" size={theme.iconSize.lg} color={theme.colors.pepper} />
          </KitButton>
        )}
      </View>
      <View style={styles.center}>
        <Progress
          variant="steps"
          value={step}
          steps={total}
          trackColor={theme.colors.surfaceContainerHigh}
          style={styles.progress}
        />
        <Text style={styles.label}>
          Paso {step} de {total}
        </Text>
      </View>
      <View style={styles.side} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
  },
  side: {
    width: theme.spacing.xxl,
    minHeight: theme.spacing.xxl,
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
  },
  progress: { flex: 1, maxWidth: 108 },
  label: {
    flexShrink: 1,
    color: theme.colors.graphite,
    fontSize: theme.typography.fontSize.sm,
    fontWeight: theme.typography.fontWeight.semibold,
  },
});
