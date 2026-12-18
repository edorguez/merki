import { View, Text, StyleSheet } from 'react-native';
import { theme } from '../styles/theme';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
  },
  textHeading: { ...theme.typography.screen, color: theme.colors.text },
  textBody: { ...theme.typography.body, color: theme.colors.text },
});

export default function NotFoundScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.textHeading}>404 - Página no encontrada</Text>
      <Text style={styles.textBody}>La pantalla que buscas no existe.</Text>
    </View>
  );
}
