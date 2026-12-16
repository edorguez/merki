import { StyleSheet, View, Text } from 'react-native';
import { Icon } from '@/components/shared/Icon';
import { theme } from '@/styles/theme';

interface HeroSectionProps {
  title: string;
  subtitle: string;
}

export function HeroSection({ title, subtitle }: HeroSectionProps) {
  return (
    <View style={styles.container}>
      <View style={styles.textContainer}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <Icon name="receipt" size={theme.iconSize.xxl} color={theme.colors.primaryPressed} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.parchmentCard,
    padding: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  textContainer: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  title: {
    fontSize: theme.typography.fontSize.lg,
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.charcoalPrimary,
    letterSpacing: theme.typography.letterSpacing.lg,
  },
  subtitle: {
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.graphite,
  },
});
