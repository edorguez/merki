import { createStyleSheet } from '@/styles/createStyleSheet';
import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useFadeSlideIn } from '../../hooks/animations';
import { useAppTheme } from '../../styles/theme';

export interface StepCopyProps {
  title: string;
  titleAccent: string;
  subtitle: string;
  inline?: boolean;
  compact?: boolean;
}

export function StepCopy({ title, titleAccent, subtitle, inline, compact }: StepCopyProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const heading = useFadeSlideIn({ delay: 130 });
  const accent = useFadeSlideIn({ delay: 220 });
  const description = useFadeSlideIn({ delay: 290 });

  return (
    <View style={[styles.copy, compact && styles.compact]}>
      <View accessible accessibilityRole="header" accessibilityLabel={title + ' ' + titleAccent}>
        {inline ? (
          <Animated.Text style={[styles.heading, heading]}>
            {title} <Text style={styles.accent}>{titleAccent}</Text>
          </Animated.Text>
        ) : (
          <>
            <Animated.Text style={[styles.heading, heading]}>{title}</Animated.Text>
            <Animated.Text style={[styles.heading, styles.accent, accent]}>
              {titleAccent}
            </Animated.Text>
          </>
        )}
      </View>
      <Animated.View style={description}>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </Animated.View>
    </View>
  );
}

const getStyles = createStyleSheet(theme => ({
  compact: { gap: theme.spacing.xs },
  copy: { alignItems: 'center', gap: theme.spacing.md },
  heading: { ...theme.typography.display, textAlign: 'center', color: theme.colors.pepper },
  accent: { color: theme.colors.primaryText },
  subtitle: {
    ...theme.typography.body,
    textAlign: 'center',
    maxWidth: 310,
    color: theme.colors.graphite,
  },
}));
