import { FloatingInput } from '@/components/kit/ui/floating-input';
import { floatingInputProps } from '@/styles/inputs';
import { theme } from '@/styles/theme';
import { Icon } from './Icon';

interface ProductNameFieldProps {
  value: string;
  onChangeText: (name: string) => void;
  disabled?: boolean;
  error?: string;
}

export function ProductNameField({ value, onChangeText, disabled, error }: ProductNameFieldProps) {
  return (
    <FloatingInput
      {...floatingInputProps}
      label="Nombre del producto"
      placeholder="Ej. Harina Pan"
      value={value}
      onChangeText={onChangeText}
      maxLength={100}
      clearable
      editable={!disabled}
      error={error}
      left={<Icon name="shopping-bag" size={18} color={theme.colors.textSecondary} />}
    />
  );
}
