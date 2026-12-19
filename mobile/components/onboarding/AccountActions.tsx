import { createStyleSheet } from '@/styles/createStyleSheet';
import { useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useFadeSlideIn, usePrefersReducedMotion } from '../../hooks/animations';
import { useAppTheme } from '../../styles/theme';
import { Button } from '../Button';
import { Button as KitButton } from '../kit/ui/button';
import { StatefulButton } from '../kit/ui/stateful-button';
import { Icon } from '../shared/Icon';
import { SHORT_SCREEN_HEIGHT } from './IllustratedHero';

interface AccountActionsProps {
  onLogin: () => void;
  onRegister: () => void;
  onGuest: () => Promise<void>;
  isGuestLoading: boolean;
}

export function AccountActions({
  onLogin,
  onRegister,
  onGuest,
  isGuestLoading,
}: AccountActionsProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  const login = useFadeSlideIn({ delay: 340 });
  const register = useFadeSlideIn({ delay: 400 });
  const guest = useFadeSlideIn({ delay: 460 });
  const reduced = usePrefersReducedMotion();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height <= SHORT_SCREEN_HEIGHT;
  const size = compact ? 'md' : 'lg';
  const shortLabel = width < 360 || fontScale > 1.05;
  const hideIcons = width < 360 && fontScale > 1.15;
  return (
    <View style={[styles.actions, compact && styles.compact]}>
      <Animated.View style={login}>
        <Button
          title={shortLabel ? 'Entrar con correo' : 'Iniciar sesión con correo'}
          onPress={onLogin}
          size={size}
          fullWidth
          disabled={isGuestLoading}
          leadingIcon={
            !hideIcons && (
              <Icon name="mail" size={theme.iconSize.md} color={theme.colors.onPrimary} />
            )
          }
        />
      </Animated.View>
      <Animated.View style={register}>
        <Button
          title="Crear una cuenta"
          onPress={onRegister}
          variant="outline"
          size={size}
          fullWidth
          disabled={isGuestLoading}
          style={styles.outline}
          leadingIcon={
            !hideIcons && (
              <Icon name="person-add" size={theme.iconSize.md} color={theme.colors.graphite} />
            )
          }
        />
      </Animated.View>
      <Animated.View style={guest}>
        {reduced ? (
          <KitButton
            onPress={onGuest}
            variant="ghost"
            color={theme.colors.primaryText}
            size={size}
            block
            disabled={isGuestLoading}
          >
            {isGuestLoading ? 'Entrando…' : 'Entrar como invitado'}
          </KitButton>
        ) : (
          <StatefulButton
            onPress={onGuest}
            state={isGuestLoading ? 'loading' : 'idle'}
            loadingText="Entrando…"
            variant="ghost"
            color={theme.colors.primaryText}
            size={size}
            block
          >
            Entrar como invitado
          </StatefulButton>
        )}
      </Animated.View>
    </View>
  );
}

const getStyles = createStyleSheet(theme => ({
  actions: { width: '100%', maxWidth: 400, gap: theme.spacing.sm },
  compact: { gap: theme.spacing.xs },
  outline: {
    backgroundColor: theme.colors.surfaceContainerLowest,
    borderRadius: theme.borderRadius.xl,
  },
}));
