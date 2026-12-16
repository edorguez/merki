import { StyleSheet, Text, type TextStyle, type StyleProp } from 'react-native';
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
  const reduced = usePrefersReducedMotion();
  const text = String(children);
  const flat = StyleSheet.flatten(style) ?? {};
  const value = Number(text.replace(/[^0-9-]/g, ''));
  if (reduced || !/[0-9]/.test(text) || !Number.isSafeInteger(value))
    return <Text style={style}>{text}</Text>;
  return (
    <NumberTicker
      value={value}
      formattedValue={text}
      size={flat.fontSize ?? theme.typography.fontSize.md}
      // Each digit is a vertical strip. Margins or a custom line height on
      // each row would shift the visible digit away from the actual value.
      fontWeight={flat.fontWeight}
      color={typeof flat.color === 'string' ? flat.color : theme.colors.text}
      flash={false}
    />
  );
}
