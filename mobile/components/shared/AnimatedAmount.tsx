import {
  StyleSheet,
  Text,
  useWindowDimensions,
  type TextStyle,
  type StyleProp,
} from 'react-native';
import { NumberTicker } from '@/components/kit/ui/number-ticker';
import { usePrefersReducedMotion } from '@/hooks/animations';
import { useAppTheme } from '@/styles/theme';
/** Accept the existing display string so currency rounding and privacy stay upstream. */
export function AnimatedAmount({
  children,
  style,
}: {
  children: string | number;
  style?: StyleProp<TextStyle>;
}) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const reduced = usePrefersReducedMotion();
  const text = String(children);
  const flat: TextStyle = StyleSheet.flatten([theme.typography.body, style]) ?? {};
  const value = Number(text.replace(/[^0-9-]/g, ''));
  // A rolling strip cannot wrap. Use native text when the user enlarges it.
  if (reduced || fontScale > 1 || !/[0-9]/.test(text) || !Number.isSafeInteger(value))
    return (
      <Text accessibilityLabel={text} style={flat}>
        {text}
      </Text>
    );
  return (
    <NumberTicker
      value={value}
      formattedValue={text}
      size={flat.fontSize}
      // Each digit is a vertical strip. Margins or a custom line height on
      // each row would shift the visible digit away from the actual value.
      textStyle={{
        lineHeight: flat.lineHeight,
        letterSpacing: flat.letterSpacing,
        fontWeight: flat.fontWeight,
      }}
      color={typeof flat.color === 'string' ? flat.color : theme.colors.text}
      flash={false}
    />
  );
}
