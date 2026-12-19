import { createStyleSheet } from '@/styles/createStyleSheet';
import { Text, View } from 'react-native';
import { useAppTheme } from '../../styles/theme';
import { TopAppBar } from '../shared/TopAppBar';
import { Progress } from '../kit/ui/progress';

interface StepHeaderProps {
  step: number;
  total: number;
  onBack?: () => void;
}

export function StepHeader({ step, total, onBack }: StepHeaderProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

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

const getStyles = createStyleSheet(theme => ({
  center: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
  },
  progress: { flex: 1, maxWidth: 108 },
  label: { ...theme.typography.label, flexShrink: 1, color: theme.colors.graphite },
}));
