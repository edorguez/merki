import { toast, type ToastOptions } from '@/components/kit/ui/toast';

/**
 * Merki's single toast API. Every screen, hook and service shows feedback through
 * `showToast` and the one `<AppToaster />` mounted in the root layout, so toasts look
 * and behave the same everywhere (ExpoKit `Toast`, `default` variant, top of screen).
 */

export const UNEXPECTED_ERROR_MESSAGE = 'Ocurrió un error inesperado. Inténtalo de nuevo.';
export const UNEXPECTED_ERROR_TOAST_ID = 'unexpected-error';

type ToastTone = 'success' | 'error' | 'warning' | 'info';

export type ShowToastOptions = Omit<ToastOptions, 'toaster'>;

/**
 * Toasts with the same tone and text share an id, so repeating an action (e.g. tapping
 * "Iniciar sesión" twice with an empty field) refreshes one toast instead of stacking copies.
 */
function show(tone: ToastTone, title: string, options?: ShowToastOptions): string {
  return toast[tone](title, { id: `${tone}:${title}`, ...options });
}

/** The error's own message when it has one, otherwise the Spanish fallback. */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

export const showToast = {
  success: (title: string, options?: ShowToastOptions) => show('success', title, options),
  error: (title: string, options?: ShowToastOptions) => show('error', title, options),
  warning: (title: string, options?: ShowToastOptions) => show('warning', title, options),
  info: (title: string, options?: ShowToastOptions) => show('info', title, options),
  /** Error toast with the error's message, or `fallback` when it has none. */
  fromError: (error: unknown, fallback: string, options?: ShowToastOptions) =>
    show('error', getErrorMessage(error, fallback), options),
  /** Generic error toast for failures the user can't act on. Repeats collapse into one toast. */
  unexpected: (error?: unknown) => {
    if (__DEV__ && error !== undefined) console.warn('[toast] Unexpected error', error);
    return show('error', UNEXPECTED_ERROR_MESSAGE, { id: UNEXPECTED_ERROR_TOAST_ID });
  },
  dismiss: (id?: string) => toast.dismiss(id),
};
