import { StyleSheet, Text, View } from 'react-native';
import { theme } from '../../styles/theme';
import { TopAppBar } from '../shared/TopAppBar';
import { Progress } from '../kit/ui/progress';

interface StepHeaderProps {
  step: number;
  total: number;
  onBack?: () => void;
}

export function StepHeader({ step, total, onBack }: StepHeaderProps) {
  return (
    <TopAppBar onBackPress={onBack}>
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
    </TopAppBar>
  );
}

const styles = StyleSheet.create({
  center: {
    width: '100%',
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
