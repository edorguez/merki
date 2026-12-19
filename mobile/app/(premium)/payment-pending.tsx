import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, CardDescription } from '@/components/kit/ui/card';
import { ProgressSteps } from '@/components/kit/ui/progress-steps';
import { ResultScreen } from '@/components/shared/ResultScreen';
import { createStyleSheet } from '@/styles/createStyleSheet';
import { useAppTheme } from '@/styles/theme';

const STEPS = ['Plan', 'Pago', 'Revisión'];

export default function PaymentPendingScreen() {
  const theme = useAppTheme();
  const styles = getStyles(theme);
  const router = useRouter();

  return (
    <ResultScreen
      variant="pending"
      title="Pago en revisión"
      description={'Recibimos los datos de tu Pago Móvil.\nNo necesitas volver a enviarlos.'}
      onAction={() => router.replace('/(tabs)')}
    >
      <Card gap={theme.spacing.md}>
        <ProgressSteps current={2} steps={STEPS} />
        <View style={styles.divider} />
        <CardDescription style={styles.note}>
          Puedes seguir usando Merki mientras revisamos tu pago.
        </CardDescription>
      </Card>
    </ResultScreen>
  );
}

const getStyles = createStyleSheet(({ colors }) => ({
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.outlineVariant },
  note: { textAlign: 'center', color: colors.onSurface },
}));
