import { createStyleSheet } from '@/styles/createStyleSheet';
import { View } from 'react-native';
import { Button } from '@/components/kit/ui/button';
import { Icon } from '@/components/shared/Icon';
import { useAppTheme } from '@/styles/theme';

interface ScannerControlsProps {
  busy: boolean;
  onCapture: () => void;
  onFlip: () => void;
}

export function ScannerControls({ busy, onCapture, onFlip }: ScannerControlsProps) {
  const theme = useAppTheme();
  const styles = getStyles(theme);

  return (
    <View style={styles.dock}>
      <Button
        pill
        variant="accent"
        color={theme.colors.primary}
        textStyle={styles.label}
        style={styles.capture}
        disabled={busy}
        onPress={onCapture}
        left={<Icon name="photo-camera" size={theme.iconSize.md} color={theme.colors.onPrimary} />}
      >
        Escanear
      </Button>
      <Button
        pill
        size="icon"
        variant="secondary"
        accessibilityLabel="Cambiar cámara"
        disabled={busy}
        onPress={onFlip}
      >
        <Icon
          name="flip-camera-ios"
          size={theme.iconSize.lg}
          color={theme.colors.charcoalPrimary}
        />
      </Button>
    </View>
  );
}

const getStyles = createStyleSheet(theme => ({
  dock: {
    bottom: theme.spacing.md,
    position: 'absolute',
    width: '80%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    padding: theme.spacing.xs,
    backgroundColor: theme.colors.warmCanvas,
    borderRadius: theme.borderRadius.full,
  },
  capture: { flex: 1 },
  label: { color: theme.colors.onPrimary },
}));
