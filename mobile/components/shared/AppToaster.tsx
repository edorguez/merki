import { Toaster } from '@/components/kit/ui/toast';

export const TOAST_DURATION_MS = 4000;

/**
 * The app's only toast host. Mounted once in the root layout above every screen:
 * ExpoKit `Toast` in its `rich` variant (solid tone-filled card with auto-contrasted
 * text/icon and draining timer), pinned to the top so it never collides with the
 * floating nav bars, bottom sheets, footer buttons or the keyboard. Show toasts with
 * `showToast` from `@/lib/toast`.
 */
export function AppToaster() {
  return (
    <Toaster
      position="top"
      variant="rich"
      safeArea
      duration={TOAST_DURATION_MS}
      visibleToasts={3}
    />
  );
}
