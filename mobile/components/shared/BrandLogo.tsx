import { Image } from 'expo-image';
import type { ImageStyle, StyleProp } from 'react-native';
import { MERKI_LOGO } from '@/constants/images';

export function BrandLogo({ style }: { style?: StyleProp<ImageStyle> }) {
  return (
    <Image source={MERKI_LOGO} accessibilityLabel="Merki" contentFit="contain" style={style} />
  );
}
