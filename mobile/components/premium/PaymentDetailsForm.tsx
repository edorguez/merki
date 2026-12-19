import { StyleSheet, View } from 'react-native';
import { Card, CardTitle } from '@/components/kit/ui/card';
import { DatePicker } from '@/components/kit/ui/date-picker';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { Select } from '@/components/kit/ui/select';
import { CurrencyAmountInput } from '@/components/shared/CurrencyAmountInput';
import { useFloatingInputProps } from '@/styles/inputs';
import { theme } from '@/styles/theme';
import { stripAccents } from '@/utils/stripAccents';

const CI_PREFIXES = ['V', 'E', 'P', 'J', 'G', 'R'];

const BANKS = [
  { code: '0102', name: 'Banco de Venezuela' },
  { code: '0104', name: 'Banco Venezolano de Crédito' },
  { code: '0105', name: 'Banco Mercantil' },
  { code: '0108', name: 'BBVA Provincial' },
  { code: '0114', name: 'Bancaribe' },
  { code: '0115', name: 'Banco Exterior' },
  { code: '0128', name: 'Banco Caroní' },
  { code: '0134', name: 'Banesco' },
  { code: '0137', name: 'Banco Sofitasa' },
  { code: '0138', name: 'Banco Plaza' },
  { code: '0146', name: 'Bangente' },
  { code: '0151', name: 'Banco Fondo Común' },
  { code: '0156', name: '100% Banco' },
  { code: '0157', name: 'Delsur Banco Universal' },
  { code: '0163', name: 'Banco del Tesoro' },
  { code: '0168', name: 'Bancrecer' },
  { code: '0169', name: 'R4 Banco Microfinanciero C.A.' },
  { code: '0171', name: 'Banco Activo' },
  { code: '0172', name: 'Bancamiga Banco Universal, C.A.' },
  { code: '0173', name: 'Banco Internacional de Desarrollo' },
  { code: '0174', name: 'Banplus' },
  { code: '0175', name: 'Banco Digital de los Trabajadores, Banco Universal' },
  { code: '0177', name: 'BANFANB' },
  { code: '0178', name: 'N58 Banco Digital Banco Microfinanciero S A' },
  { code: '0191', name: 'Banco Nacional de Crédito' },
] as const;

const BANK_OPTIONS = BANKS.map(({ code, name }) => ({
  label: `${code} · ${name}`,
  value: `${code} - ${stripAccents(name).toUpperCase()}`,
}));

export interface PaymentDetails {
  prefix: string;
  ci: string;
  bank: string;
  date: Date | null;
  amount: number | null;
  reference: string;
}

interface PaymentDetailsFormProps {
  value: PaymentDetails;
  onChange: <K extends keyof PaymentDetails>(key: K, next: PaymentDetails[K]) => void;
  errors: Partial<Record<keyof PaymentDetails, string>>;
  disabled: boolean;
}

export function PaymentDetailsForm({ value, onChange, errors, disabled }: PaymentDetailsFormProps) {
  const floatingInputProps = useFloatingInputProps();

  return (
    <Card gap={theme.spacing.md}>
      <CardTitle>Datos de tu pago</CardTitle>
      <View style={styles.row}>
        <Select<string>
          {...floatingInputProps}
          label="Tipo"
          options={CI_PREFIXES}
          value={value.prefix}
          onValueChange={next => onChange('prefix', next)}
          disabled={disabled}
          style={styles.prefix}
        />
        <FloatingInput
          {...floatingInputProps}
          style={styles.id}
          label="Cédula / RIF"
          value={value.ci}
          onChangeText={text => onChange('ci', text.replace(/\D/g, ''))}
          keyboardType="number-pad"
          maxLength={9}
          editable={!disabled}
          error={errors.ci}
        />
      </View>
      <Select
        {...floatingInputProps}
        label="Banco de origen"
        options={BANK_OPTIONS}
        presentation="sheet"
        searchable
        optionTextStyle={floatingInputProps.inputStyle}
        searchPlaceholder="Buscar por nombre o código"
        value={value.bank || null}
        onValueChange={next => onChange('bank', next)}
        disabled={disabled}
        error={errors.bank}
      />
      <DatePicker
        {...floatingInputProps}
        label="Fecha de pago"
        presentation="sheet"
        locale="es-VE"
        weekStartsOn={1}
        formatOptions={{ day: '2-digit', month: '2-digit', year: 'numeric' }}
        value={value.date}
        onChange={next => onChange('date', next)}
        disabled={disabled}
        error={errors.date}
      />
      <CurrencyAmountInput
        label="Monto pagado"
        currencySymbol="Bs."
        value={value.amount}
        onValueChange={next => onChange('amount', next)}
        editable={!disabled}
        error={errors.amount}
      />
      <FloatingInput
        {...floatingInputProps}
        label="N.º de referencia"
        value={value.reference}
        onChangeText={text => onChange('reference', text.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={50}
        editable={!disabled}
        error={errors.reference}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm },
  prefix: { width: theme.spacing.xxl * 2 },
  id: { flex: 1 },
});
