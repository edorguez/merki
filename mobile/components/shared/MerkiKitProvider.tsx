import type { ReactNode } from 'react';
import { KitProvider, type ThemeOverrides } from '@/lib/kit';
import { theme, darkTheme, useAppTheme, type AppTheme } from '../../styles/theme';

function kitColors({ colors: c, dark }: AppTheme) {
  return {
    background: c.background,
    foreground: c.text,
    card: c.surfaceContainerLowest,
    cardForeground: c.pepper,
    popover: c.surfaceContainerLowest,
    muted: c.surfaceContainerLow,
    mutedForeground: c.onSurfaceVariant,
    border: c.outlineVariant,
    input: c.outline,
    primary: c.primary,
    primaryForeground: c.onPrimary,
    accent: c.focus,
    accentForeground: c.black,
    secondary: c.surfaceContainer,
    secondaryForeground: c.text,
    ring: c.focus,
    success: c.success,
    warning: c.warning,
    danger: c.error,
    dangerForeground: dark ? c.black : c.white,
  };
}

export const merkiKitOptions: ThemeOverrides = {
  accent: theme.colors.primary,
  radius: 16,
  colors: {
    light: kitColors(theme),
    dark: kitColors(darkTheme),
  },
  labels: {
    clearSearch: 'Borrar búsqueda',
    selectPlaceholder: 'Selecciona...',
    search: 'Buscar',
    noResults: 'Sin resultados',
    noOptions: 'No hay opciones',
    nothingMatches: q => 'Sin resultados para ' + q,
    done: 'Listo',
    clear: 'Borrar',
    chooseMonth: 'Elegir mes',
    chooseYear: 'Elegir año',
    backToDays: 'Volver a los días',
    goToToday: 'Ir a hoy',
    today: 'Hoy',
    notSet: 'Sin definir',
    selectDate: 'Selecciona la fecha...',
    noneSelected: 'Sin selección',
    expandNotification: 'Expandir notificación',
    collapseNotification: 'Contraer notificación',
    close: 'Cerrar',
    dismiss: 'Descartar',
    closeSheet: 'Cerrar panel',
    sheetGrabber: 'Control de panel',
    sheetResizeHint: 'Desliza para cambiar el tamaño',
    sheetResizeOrCloseHint: 'Desliza para cambiar el tamaño o cerrar',
    action: 'Acción',
    loading: 'Cargando',
    clearField: field => 'Borrar ' + field,
    back: 'Volver',
    previous: 'Anterior',
    next: 'Siguiente',
    goToSlide: n => 'Ir a la tarjeta ' + n,
    delete: 'Eliminar',
    remove: item => 'Eliminar ' + item,
    increase: 'Aumentar',
    decrease: 'Disminuir',
    increaseItem: item => 'Aumentar ' + item,
    decreaseItem: item => 'Disminuir ' + item,
    showPassword: 'Mostrar contraseña',
    hidePassword: 'Ocultar contraseña',
    passwordStrength: level => 'Seguridad de la contraseña: ' + level,
    passwordLevels: ['Muy corta', 'Débil', 'Aceptable', 'Fuerte', 'Muy fuerte'],
    passwordsMatch: 'Las contraseñas coinciden',
    passwordsDontMatch: 'Las contraseñas no coinciden',
    stepOf: (step, total, label) => 'Paso ' + step + ' de ' + total + ', ' + label,
    stepCurrent: 'actual',
    stepCompleted: 'completado',
    stepNeedsAttention: 'requiere atención',
    stepNotStarted: 'sin iniciar',
    allStepsComplete: 'Pasos completados',
    slideToConfirm: 'Desliza para confirmar',
    confirmed: 'Confirmado',
    confirmHint: 'Toca dos veces para confirmar',
  },
};

export function MerkiKitProvider({ children }: { children: ReactNode }) {
  const { dark } = useAppTheme();
  return (
    <KitProvider scheme={dark ? 'dark' : 'light'} {...merkiKitOptions}>
      {children}
    </KitProvider>
  );
}
