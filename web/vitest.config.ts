import { resolve } from 'path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      include: [
        'src/utils/format.ts',
        'src/lib/api.ts',
        'src/services/paymentService.ts',
        'src/hooks/usePayments.ts',
        'src/hooks/usePageMeta.ts',
        'src/hooks/home/useReducedMotion.ts',
        'src/hooks/home/useScrollProgress.ts',
        'src/hooks/auth/AuthProvider.tsx',
        'src/components/auth/LoginPage.tsx',
        'src/components/admin/payments/RejectReasonModal.tsx',
        'src/components/admin/payments/ApproveConfirmModal.tsx',
        'src/components/admin/payments/PaymentsPage.tsx',
        'src/components/home/Counter.tsx',
        'src/components/home/DownloadButtons.tsx',
      ],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
})
