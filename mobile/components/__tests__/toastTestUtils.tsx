import type { ReactNode } from 'react';
import { AppToaster } from '@/components/shared/AppToaster';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

/**
 * Test wrapper that mirrors the root layout: kit theme plus the app-wide toast host,
 * so screens' `showToast` calls render visible toasts that tests can query.
 */
export function ToastTestProvider({ children }: { children: ReactNode }) {
  return (
    <MerkiKitProvider>
      {children}
      <AppToaster />
    </MerkiKitProvider>
  );
}
