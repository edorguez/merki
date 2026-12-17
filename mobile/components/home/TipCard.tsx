import { StyleSheet, View, Text } from 'react-native';
import { Card } from '@/components/kit/ui/card';
import { Icon } from '@/components/shared/Icon';
import { theme } from '@/styles/theme';

const { colors, spacing, typography, borderRadius, iconSize } = theme;

interface TipCardProps {
  title: string;
  text: string;
  icon?: string;
  onPress?: () => void;
}

export function TipCard({ title, text, icon = 'lightbulb', onPress }: TipCardProps) {
  return (
    <Card
      padding={spacing.md}
      gap={0}
      onPress={onPress}
      accessibilityLabel={onPress ? `${title}: ${text}` : undefined}
      style={styles.card}
    >
      <View pointerEvents="none" style={styles.blurCircle} />
      <View style={styles.row}>
        <View style={styles.iconContainer}>
          <Icon name={icon} size={iconSize.lg} color={colors.deepAmber} />
        </View>
        <View style={styles.content}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.text}>{text}</Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.sunburstYellow,
    borderWidth: 0,
  },
  blurCircle: {
    position: 'absolute',
    right: -spacing.lg,
    bottom: -spacing.lg,
    width: 128,
    height: 128,
    backgroundColor: colors.white + '33',
    borderRadius: 64,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  iconContainer: {
    backgroundColor: colors.white,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  content: {
    flex: 1,
    gap: spacing.xxs,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: typography.fontWeight.semibold,
    color: colors.pepper,
    letterSpacing: -0.2,
  },
  text: {
    fontSize: typography.fontSize.sm,
    lineHeight: 20,
    color: colors.pepper,
    opacity: 0.85,
    fontWeight: typography.fontWeight.regular,
  },
});
