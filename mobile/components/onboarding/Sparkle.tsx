import type { ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useScaleIn } from '../../hooks/animations';
import { theme } from '../../styles/theme';

interface SparkleProps {
  size: number;
  delay: number;
  color?: string;
  position: Pick<ViewStyle, 'top' | 'left'>;
}

export function Sparkle({ size, delay, color = theme.colors.secondary, position }: SparkleProps) {
  const enter = useScaleIn({ delay, from: 0.2 });
  return (
    <Animated.View style={[{ position: 'absolute' }, position, enter]}>
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Path d="M16 0Q18 14 32 16Q18 18 16 32Q14 18 0 16Q14 14 16 0" fill={color} />
      </Svg>
    </Animated.View>
  );
}
