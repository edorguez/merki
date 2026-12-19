import { Image } from 'expo-image';
import type { ImageStyle, StyleProp } from 'react-native';
import { useAppTheme } from '@/styles/theme';
import { MERKI_LOGO, MERKI_LOGO_DARK } from '@/constants/images';

export function BrandLogo({ style }: { style?: StyleProp<ImageStyle> }) {
  const { dark } = useAppTheme();
  return (
    <Image
      source={dark ? MERKI_LOGO_DARK : MERKI_LOGO}
      accessibilityLabel="Merki"
      contentFit="contain"
      accessibilityIgnoresInvertColors
      style={style}
    />
  );
}
