import { type ReactNode } from 'react';
import { type ViewStyle, type StyleProp } from 'react-native';
import { Button as KitButton } from '@/components/kit/ui/button';
import { StatefulButton } from '@/components/kit/ui/stateful-button';
type Variant = 'primary' | 'secondary' | 'outline' | 'neutral' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  isLoading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  isLoading,
  disabled = false,
  fullWidth = false,
  style,
}: ButtonProps) {
  const shared = { onPress, size, block: fullWidth, style, disabled, accessibilityLabel: title };
  if (isLoading !== undefined && !leadingIcon && !trailingIcon)
    return (
      <StatefulButton
        {...shared}
        variant={variant === 'neutral' ? 'outline' : variant}
        state={isLoading ? 'loading' : 'idle'}
        loadingText="Cargando"
      >
        {title}
      </StatefulButton>
    );
  return (
    <KitButton
      {...shared}
      variant={variant === 'neutral' ? 'outline' : variant}
      loading={isLoading}
      left={leadingIcon}
      right={trailingIcon}
    >
      {title}
    </KitButton>
  );
}
