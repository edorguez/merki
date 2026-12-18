import { alpha } from '@/lib/kit';
import { StyleSheet } from 'react-native';
import { AppTheme } from './theme';

export function createScanStyles(theme: AppTheme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.black,
    },
    cameraContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    guidance: {
      position: 'absolute',
      bottom: theme.spacing.xl,
      alignSelf: 'center',
      maxWidth: '84%',
    },
    statusContainer: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      backgroundColor: alpha(theme.colors.white, 0.9),
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.sm,
      borderRadius: theme.borderRadius.full,
    },
    statusDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    statusText: {
      color: theme.colors.midnight,
      fontSize: theme.typography.fontSize.sm,
      fontWeight: theme.typography.fontWeight.semibold,
      letterSpacing: 0.5,
    },
    overlayPanels: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'column',
    },
    overlayTint: {
      backgroundColor: 'rgba(0, 0, 0, 0.4)',
    },
    overlayMiddleRow: {
      flexDirection: 'row',
      height: 180,
      alignItems: 'stretch',
    },
    scanArea: {
      width: '80%',
      maxWidth: 380,
      height: 180,
    },
    cornerLine: {
      position: 'absolute',
      backgroundColor: theme.colors.white,
      borderRadius: 1.5,
    },
    cornerVertical: {
      width: 3,
      height: 24,
    },
    cornerHorizontal: {
      width: 24,
      height: 3,
    },
    hintText: {
      color: theme.colors.white,
      fontSize: theme.typography.fontSize.sm,
      textAlign: 'center',
      backgroundColor: alpha(theme.colors.midnight, 0.75),
      padding: theme.spacing.sm,
      borderRadius: theme.borderRadius.xl,
      overflow: 'hidden',
    },
  });
}
