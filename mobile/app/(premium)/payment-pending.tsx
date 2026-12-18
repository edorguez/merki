import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Clock3 } from 'lucide-react-native';
import { Button } from '@/components/Button';
import { Card, CardDescription } from '@/components/kit/ui/card';
import { ProgressSteps } from '@/components/kit/ui/progress-steps';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { theme } from '@/styles/theme';

const STEPS = ['Plan', 'Pago', 'Revisión'];

export default function PaymentPendingScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <BrandLogo style={styles.logo} />
        <View style={styles.message}>
          <View style={styles.clock}>
            <Clock3 size={theme.iconSize.xxxl} color={theme.colors.secondaryText} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            Pago en revisión
          </Text>
          <Text style={styles.description}>
            Recibimos tu comprobante. Nuestro equipo verificará los datos del pago.
          </Text>
          <Card gap={theme.spacing.md}>
            <ProgressSteps current={2} steps={STEPS} />
            <View style={styles.divider} />
            <CardDescription style={styles.note}>
              Puedes seguir usando Merki mientras revisamos tu pago.
            </CardDescription>
          </Card>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          title="Ir al inicio"
          onPress={() => router.replace('/(tabs)')}
          size="lg"
          fullWidth
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { flexGrow: 1, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.lg },
  logo: { height: theme.sizes.iconButton, width: '100%' },
  message: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  clock: {
    alignSelf: 'center',
    padding: theme.spacing.lg,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.secondaryContainer,
  },
  title: {
    fontSize: theme.typography.fontSize.headlineSmall,
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.pepper,
    textAlign: 'center',
  },
  description: {
    fontSize: theme.typography.fontSize.md,
    color: theme.colors.onSurface,
    textAlign: 'center',
    paddingHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.md,
    lineHeight: theme.spacing.lg,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.outlineVariant },
  note: { textAlign: 'center', color: theme.colors.onSurface },
  footer: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
});
