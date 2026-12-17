import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useFadeSlideIn } from '../../hooks/animations';
import { theme } from '../../styles/theme';

interface LegalLinksProps {
  onOpen: (path: '/terms' | '/privacy') => void;
}

export function LegalLinks({ onOpen }: LegalLinksProps) {
  const enter = useFadeSlideIn({ delay: 520 });
  return (
    <Animated.View style={[styles.footer, enter]}>
      <Text style={styles.text}>Al continuar, aceptas nuestros</Text>
      <View style={styles.links}>
        <Text
          style={[styles.text, styles.link]}
          onPress={() => onOpen('/terms')}
          accessibilityRole="link"
        >
          Términos de Servicio
        </Text>
        <View style={styles.privacy}>
          <Text style={styles.text}>y </Text>
          <Text
            style={[styles.text, styles.link]}
            onPress={() => onOpen('/privacy')}
            accessibilityRole="link"
          >
            Política de Privacidad
          </Text>
          <Text style={styles.text}>.</Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  footer: { alignItems: 'center', gap: theme.spacing.xxs },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.spacing.xxs,
  },
  privacy: { flexDirection: 'row', maxWidth: '100%' },
  text: {
    color: theme.colors.graphite,
    fontSize: theme.typography.fontSize.xs,
    textAlign: 'center',
  },
  link: {
    flexShrink: 1,
    textDecorationLine: 'underline',
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.secondaryText,
  },
});
