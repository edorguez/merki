import { createStyleSheet } from '@/styles/createStyleSheet';
import { useBackOrReplace } from '@/hooks/useBackOrReplace';
import { useEffect, useState, useRef } from 'react';
import { View, ScrollView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Dialog } from '@/components/kit/ui/dialog';
import { PaymentSummaryCard } from '@/components/premium/PaymentSummaryCard';
import { PaymentDetailsForm, type PaymentDetails } from '@/components/premium/PaymentDetailsForm';
import { useAppTheme } from '@/styles/theme';
import { Button } from '@/components/Button';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { showToast } from '@/lib/toast';
import { useAuth } from '@/store/authStore';
import { useBCV } from '@/store/bcvStore';
import { createPayment } from '@/services/paymentService';
import { PAGO_MOVIL_INFO } from '@/lib/env';
import { formatAmount } from '@/utils/currency';
import { roundCurrency, toCents } from '@/utils/priceUtils';

const IS_PAGO_MOVIL_CONFIGURED = Boolean(
  PAGO_MOVIL_INFO.phone && PAGO_MOVIL_INFO.identification && PAGO_MOVIL_INFO.bankName
);

export default function PagoMovilScreen() {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const router = useRouter();
  const goBack = useBackOrReplace('/(tabs)/profile');

  const { user } = useAuth();
  const { rate: bcvRate, isLoading: rateLoading } = useBCV();

  const { billing, usdPrice, periodLabel } = useLocalSearchParams<{
    billing: string;
    usdPrice: string;
    periodLabel: string;
  }>();

  const parsedUsd = parseFloat(usdPrice || '0');
  const usdValue = Number.isFinite(parsedUsd) && parsedUsd > 0 ? roundCurrency(parsedUsd) : 0;
  const rateUsd = bcvRate?.usdRate ?? 0;
  const bsValue = rateUsd > 0 && usdValue > 0 ? roundCurrency(usdValue * rateUsd) : 0;

  const [details, setDetails] = useState<PaymentDetails>({
    prefix: 'V',
    ci: '',
    bank: '',
    date: null,
    amount: null,
    reference: '',
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof PaymentDetails, string>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    enteredBs: number;
    date: Date;
    rate: number;
  } | null>(null);
  const isSubmittingRef = useRef(false);

  const confirmationExpired = pendingConfirm !== null && pendingConfirm.rate !== rateUsd;

  useEffect(() => {
    if (!confirmationExpired) return;
    setPendingConfirm(null);
    showToast.warning(
      rateUsd > 0
        ? 'La tasa BCV cambió. Revisa el monto y vuelve a enviar el comprobante.'
        : 'Tasa BCV no disponible. Verifica tu conexión e intenta de nuevo.'
    );
  }, [confirmationExpired, rateUsd]);

  function updateField<K extends keyof PaymentDetails>(key: K, next: PaymentDetails[K]) {
    setDetails(prev => ({ ...prev, [key]: next }));
    if (fieldErrors[key]) setFieldErrors(prev => ({ ...prev, [key]: undefined }));
  }

  const submitPayment = async (enteredBs: number, selectedDate: Date) => {
    if (isSubmittingRef.current || isSubmitting) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const monthsMap: Record<string, number> = {
      monthly: 1,
      quarterly: 3,
      annual: 12,
    };

    const paidAt = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate()
    ).toISOString();

    try {
      await createPayment(
        {
          numberOfMonths: monthsMap[billing] || 1,
          referenceNumber: details.reference,
          bankName: details.bank,
          amountBs: roundCurrency(enteredBs),
          amountUsd: usdValue,
          priceBcv: rateUsd,
          identification: `${details.prefix}${details.ci}`,
          isDiscount: false,
          paidAt,
        },
        user?.id
      );
      router.replace('/(premium)/payment-pending');
    } catch (err) {
      showToast.fromError(err, 'Error al procesar el pago');
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting || !IS_PAGO_MOVIL_CONFIGURED) return;

    const errors: typeof fieldErrors = {};
    const { amount: enteredBs, date } = details;
    if (!details.ci) errors.ci = 'Ingresa tu cédula o RIF';
    if (!details.bank) errors.bank = 'Selecciona el banco de origen';
    if (!date) errors.date = 'Selecciona la fecha de pago';
    if (enteredBs == null || !Number.isFinite(enteredBs) || enteredBs <= 0) {
      errors.amount = 'Ingresa un monto mayor a cero';
    }
    if (!details.reference) errors.reference = 'Ingresa el número de referencia';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !date || enteredBs == null) {
      showToast.error('Completa todos los campos obligatorios');
      return;
    }

    if (!bcvRate || rateUsd <= 0) {
      showToast.error('Tasa BCV no disponible. Verifica tu conexión e intenta de nuevo.');
      return;
    }

    if (!Number.isFinite(usdValue) || usdValue <= 0) {
      showToast.error('Monto del plan inválido. Regresa e intenta de nuevo.');
      return;
    }

    // Compare in cents so a difference of exactly 5% needs no confirmation.
    const expectedCents = toCents(bsValue);
    if (expectedCents > 0 && Math.abs(toCents(enteredBs) - expectedCents) * 20 > expectedCents) {
      setPendingConfirm({ enteredBs, date, rate: rateUsd });
      return;
    }

    await submitPayment(enteredBs, date);
  };

  return (
    <View style={styles.container}>
      <TopAppBar title="Pago Móvil" onBackPress={goBack} />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        <PaymentSummaryCard
          periodLabel={periodLabel}
          rate={rateUsd}
          rateLoading={rateLoading}
          usd={usdValue}
          bs={bsValue}
          recipient={IS_PAGO_MOVIL_CONFIGURED ? PAGO_MOVIL_INFO : null}
        />
        <PaymentDetailsForm
          value={details}
          onChange={updateField}
          errors={fieldErrors}
          disabled={isSubmitting}
        />
      </ScrollView>
      <View style={styles.footer}>
        <Button
          title="Enviar comprobante"
          onPress={handleSubmit}
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          disabled={isSubmitting || !IS_PAGO_MOVIL_CONFIGURED}
        />
      </View>
      <Dialog
        open={pendingConfirm !== null && !confirmationExpired}
        tone="warning"
        title="Monto diferente al esperado"
        description={
          pendingConfirm
            ? `El monto ingresado (Bs. ${formatAmount(pendingConfirm.enteredBs)}) difiere en más de un 5% del monto esperado (Bs. ${formatAmount(bsValue)}). ¿Deseas enviarlo de todas formas?`
            : undefined
        }
        loading={isSubmitting}
        dismissible={!isSubmitting}
        onOpenChange={open => {
          if (!open && !isSubmitting) setPendingConfirm(null);
        }}
        actions={[
          {
            label: 'Cancelar',
            role: 'cancel',
            disabled: isSubmitting,
            onPress: () => setPendingConfirm(null),
          },
          {
            label: 'Enviar de todas formas',
            role: 'primary',
            disabled: isSubmitting,
            onPress: () => {
              if (!pendingConfirm || confirmationExpired) return;
              const { enteredBs, date } = pendingConfirm;
              setPendingConfirm(null);
              void submitPayment(enteredBs, date);
            },
          },
        ]}
      />
    </View>
  );
}

const getStyles = createStyleSheet(theme => ({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scrollContent: { padding: theme.spacing.md, gap: theme.spacing.md },
  footer: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
}));
