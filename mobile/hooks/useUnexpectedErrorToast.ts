import { useEffect } from 'react';
import { showToast } from '../lib/toast';

type GlobalErrorHandler = (error: unknown, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler: () => GlobalErrorHandler | undefined;
  setGlobalHandler: (handler: GlobalErrorHandler) => void;
}

/**
 * Shows the generic "Ocurrió un error inesperado" toast for uncaught, non-fatal JS errors,
 * then hands the error to React Native's previous handler (LogBox in dev, crash reporting
 * in production). Fatal errors are left to that handler because the app can't continue.
 * Errors that a screen catches itself keep their own, more specific toast.
 */
export function useUnexpectedErrorToast(): void {
  useEffect(() => {
    const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
    if (!errorUtils) return;

    const previous = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error, isFatal) => {
      if (!isFatal) showToast.unexpected(error);
      previous?.(error, isFatal);
    });

    return () => {
      if (previous) errorUtils.setGlobalHandler(previous);
    };
  }, []);
}
