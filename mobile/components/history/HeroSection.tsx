import { StyleSheet, View } from 'react-native';
import { Card, CardDescription, CardTitle } from '@/components/kit/ui/card';
import { Icon } from '@/components/shared/Icon';
import { theme, useAppTheme } from '@/styles/theme';

interface HeroSectionProps {
  title: string;
  subtitle: string;
}

export function HeroSection({ title, subtitle }: HeroSectionProps) {
  const theme = useAppTheme();

  return (
    <Card padding={theme.spacing.md} gap={0}>
      <View style={styles.row}>
        <View style={styles.textContainer}>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{subtitle}</CardDescription>
        </View>
        <Icon name="receipt" size={theme.iconSize.xxl} color={theme.colors.primaryPressed} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  textContainer: {
    flex: 1,
    gap: theme.spacing.xxs,
  },
});
