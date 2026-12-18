import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/shared/Icon';
import { theme } from '@/styles/theme';

const benefits = [
  { icon: 'check-circle', label: 'Sin publicidad en la app' },
  { icon: 'stars', label: 'Acceso a futuras funciones' },
];

export function PremiumBenefits() {
  return (
    <View style={styles.list}>
      {benefits.map(({ icon, label }) => (
        <View key={label} style={styles.row}>
          <Icon name={icon} size={theme.iconSize.md} color={theme.colors.onPrimaryContainer} />
          <Text style={styles.text}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: theme.spacing.xs },
  row: { flexDirection: 'row', gap: theme.spacing.xs, alignItems: 'center' },
  text: { flex: 1, color: theme.colors.onPrimaryContainer, fontSize: theme.typography.fontSize.sm },
});
