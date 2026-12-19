import { useFloatingInputProps } from '@/styles/inputs';
import { PasswordInput, type PasswordInputProps } from '@/components/kit/ui/password-input';

export const MIN_PASSWORD_LENGTH = 8;

const requirements = [
  {
    label: `Mínimo ${MIN_PASSWORD_LENGTH} caracteres`,
    test: (value: string) => value.length >= MIN_PASSWORD_LENGTH,
  },
];

export function AuthPassword({
  newPassword,
  ...props
}: PasswordInputProps & { newPassword?: boolean }) {
  const floatingInputProps = useFloatingInputProps();

  return (
    <PasswordInput
      {...floatingInputProps}
      {...props}
      strength={false}
      requirements={newPassword ? requirements : false}
      autoComplete={
        newPassword || props.confirmOf !== undefined ? 'new-password' : 'current-password'
      }
      autoCapitalize="none"
      maxLength={128}
    />
  );
}
