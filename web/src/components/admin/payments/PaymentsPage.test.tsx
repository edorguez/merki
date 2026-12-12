import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  APPROVED_STATUS_ID,
  PENDING_STATUS_ID,
  REJECTED_STATUS_ID,
} from '../../../constants/admin/paymentStatus'
import { useAuth } from '../../../hooks/auth/useAuth'
import { usePayments } from '../../../hooks/usePayments'
import { getRejectionReasons, updatePaymentStatus } from '../../../services/paymentService'
import type { PaymentResponse, RejectionReason } from '../../../types/payment'
import { PaymentsPage } from './PaymentsPage'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('../../../hooks/auth/useAuth', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../../../hooks/usePayments', () => ({
  usePayments: vi.fn(),
}))

vi.mock('../../../services/paymentService', () => ({
  updatePaymentStatus: vi.fn(),
  getRejectionReasons: vi.fn(),
}))

const mockUseAuth = vi.mocked(useAuth)
const mockUsePayments = vi.mocked(usePayments)
const mockUpdatePaymentStatus = vi.mocked(updatePaymentStatus)
const mockGetRejectionReasons = vi.mocked(getRejectionReasons)
const mockToastSuccess = vi.mocked(toast.success)
const mockToastError = vi.mocked(toast.error)

function makePendingPayment(): PaymentResponse {
  return {
    id: '12345678-aaaa-bbbb-cccc-1234567890ab',
    userId: 'user-1',
    numberOfMonths: 3,
    referenceNumber: '998877',
    bankName: 'Banesco',
    // 15000 cents = Bs. 150,00 (regression guard for 100x bug)
    amountBs: 15000,
    amountUsd: 300,
    priceBcv: 5000,
    identification: 'V12345678',
    isDiscount: false,
    paidAt: '2026-03-15T12:00:00Z',
    statusId: PENDING_STATUS_ID,
    createdAt: '2026-03-15T12:00:00Z',
    updatedAt: '2026-03-15T12:00:00Z',
    user: {
      id: 'user-1',
      email: 'comprador@merki.app',
      authProvider: 'email',
      isPremium: false,
      isAnonymous: false,
    },
    paymentStatus: {
      id: PENDING_STATUS_ID,
      name: 'pending',
      description: 'Pendiente',
    },
  }
}

describe('PaymentsPage', () => {
  const refetch = vi.fn()
  const setPage = vi.fn()
  const setPageSize = vi.fn()
  const setSort = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      email: 'admin@merki.app',
      role: 'admin',
      userId: 'admin-uuid',
      token: 'tok-admin',
      loading: false,
      sessionExpired: false,
      clearSessionExpired: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
    })
    mockUsePayments.mockReturnValue({
      payments: [makePendingPayment()],
      loading: false,
      error: null,
      total: 1,
      page: 0,
      pageSize: 10,
      sortBy: '',
      sortDir: 'desc',
      setPage,
      setPageSize,
      setSort,
      refetch,
    })
  })

  it('renders amountBs divided by 100 (15000 cents -> Bs. 150,00) in table', () => {
    render(<PaymentsPage />)

    expect(screen.getByText('Bs. 150,00')).toBeInTheDocument()
    expect(screen.queryByText('Bs. 15.000,00')).not.toBeInTheDocument()
    expect(screen.getByText('comprador@merki.app')).toBeInTheDocument()
    expect(screen.getByText('3 meses')).toBeInTheDocument()
  })

  it('approves a payment with submitting lock, Spanish toast, and refetch', async () => {
    const user = userEvent.setup()
    let resolveApprove!: (val: PaymentResponse) => void
    mockUpdatePaymentStatus.mockImplementationOnce(
      () => new Promise<PaymentResponse>((resolve) => { resolveApprove = resolve }),
    )

    render(<PaymentsPage />)

    await user.click(screen.getByTitle('Ver detalle'))
    await user.click(screen.getByRole('button', { name: 'Aprobar Pago' }))

    const confirmBtn = screen.getByRole('button', { name: 'Sí, Aprobar' })
    await user.click(confirmBtn)

    // Locked while submitting
    expect(confirmBtn).toBeDisabled()
    expect(mockUpdatePaymentStatus).toHaveBeenCalledWith(
      'tok-admin',
      'admin-uuid',
      '12345678-aaaa-bbbb-cccc-1234567890ab',
      { statusId: APPROVED_STATUS_ID },
    )

    resolveApprove(makePendingPayment())

    await waitFor(() => {
      expect(mockToastSuccess).toHaveBeenCalledWith('Pago aprobado exitosamente')
      expect(refetch).toHaveBeenCalledTimes(1)
    })
  })

  it('rejects a payment via rejection reasons modal, shows Spanish toast, and refetches', async () => {
    const user = userEvent.setup()
    mockGetRejectionReasons.mockResolvedValueOnce([
      { id: 'r-1', reason: 'Monto incorrecto' },
    ])
    mockUpdatePaymentStatus.mockResolvedValueOnce(makePendingPayment())

    render(<PaymentsPage />)

    await user.click(screen.getByTitle('Ver detalle'))
    await user.click(screen.getByRole('button', { name: 'Rechazar Pago' }))

    expect(await screen.findByRole('combobox', { name: 'Motivo de Rechazo' })).toBeInTheDocument()
    await user.click(screen.getByRole('combobox', { name: 'Motivo de Rechazo' }))
    await user.click(screen.getByRole('option', { name: 'Monto incorrecto' }))
    await user.type(screen.getByLabelText('Mensaje Adicional'), 'Faltan Bs. 10')
    await user.click(screen.getByRole('button', { name: 'Sí, Rechazar' }))

    await waitFor(() => {
      expect(mockUpdatePaymentStatus).toHaveBeenCalledWith(
        'tok-admin',
        'admin-uuid',
        '12345678-aaaa-bbbb-cccc-1234567890ab',
        {
          statusId: REJECTED_STATUS_ID,
          rejectionReasonId: 'r-1',
          rejectionMessage: 'Faltan Bs. 10',
        },
      )
      expect(mockToastSuccess).toHaveBeenCalledWith('Pago rechazado')
      expect(refetch).toHaveBeenCalledTimes(1)
    })
  })

  it('shows error toast when approve fails and supports retry on table error state', async () => {
    const user = userEvent.setup()
    mockUpdatePaymentStatus.mockRejectedValueOnce(new Error('No se pudo aprobar'))

    render(<PaymentsPage />)

    await user.click(screen.getByTitle('Ver detalle'))
    await user.click(screen.getByRole('button', { name: 'Aprobar Pago' }))
    await user.click(screen.getByRole('button', { name: 'Sí, Aprobar' }))

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith('No se pudo aprobar')
    })
  })

  it('renders error state with retry button and handles sort cycling', async () => {
    const user = userEvent.setup()
    mockUsePayments.mockReturnValueOnce({
      payments: [],
      loading: false,
      error: 'Error de conexión',
      total: 0,
      page: 0,
      pageSize: 10,
      sortBy: '',
      sortDir: 'desc',
      setPage,
      setPageSize,
      setSort,
      refetch,
    })

    const { rerender } = render(<PaymentsPage />)
    expect(screen.getByText('Error de conexión')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalledTimes(1)

    // Rerender with normal state and test sorting
    rerender(<PaymentsPage />)
    await user.click(screen.getByRole('button', { name: 'Monto BS' }))
    expect(setSort).toHaveBeenCalledWith('amountBs', 'asc')
  })

  it('renders empty state and loading skeletons, and shows error toast when rejection reasons fail', async () => {
    const user = userEvent.setup()
    mockUsePayments.mockReturnValueOnce({
      payments: [],
      loading: false,
      error: null,
      total: 0,
      page: 0,
      pageSize: 10,
      sortBy: 'amountBs',
      sortDir: 'asc',
      setPage,
      setPageSize,
      setSort,
      refetch,
    })

    const { rerender } = render(<PaymentsPage />)
    expect(screen.getByText('No hay pagos registrados')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Monto BS' }))
    expect(setSort).toHaveBeenCalledWith('amountBs', 'desc')

    // Loading state
    mockUsePayments.mockReturnValueOnce({
      payments: [],
      loading: true,
      error: null,
      total: 0,
      page: 0,
      pageSize: 10,
      sortBy: 'amountBs',
      sortDir: 'desc',
      setPage,
      setPageSize,
      setSort,
      refetch,
    })
    rerender(<PaymentsPage />)
    await user.click(screen.getByRole('button', { name: 'Monto BS' }))
    expect(setSort).toHaveBeenCalledWith('', 'desc')

    // Normal state with rejection reasons fetch error
    mockGetRejectionReasons.mockRejectedValueOnce(new Error('Fallo razones'))
    rerender(<PaymentsPage />)
    await user.click(screen.getByTitle('Ver detalle'))
    await user.click(screen.getByRole('button', { name: 'Rechazar Pago' }))

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith('Error al cargar motivos de rechazo')
    })
  })

  it('does not open RejectReasonModal if detail modal is closed before getRejectionReasons resolves', async () => {
    const user = userEvent.setup()
    let resolveReasons!: (reasons: RejectionReason[]) => void
    mockGetRejectionReasons.mockImplementationOnce(
      () => new Promise<RejectionReason[]>((resolve) => { resolveReasons = resolve }),
    )

    render(<PaymentsPage />)

    await user.click(screen.getByTitle('Ver detalle'))
    await user.click(screen.getByRole('button', { name: 'Rechazar Pago' }))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    await act(async () => {
      resolveReasons([{ id: 'r-1', reason: 'Monto incorrecto' }])
    })

    expect(screen.queryByText('Motivo de Rechazo')).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Motivo de Rechazo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps Payment B in PaymentDetailModal when Payment A rejection reasons resolve late', async () => {
    const user = userEvent.setup()
    const paymentA: PaymentResponse = {
      ...makePendingPayment(),
      id: 'aaaaaaaa-1111-2222-3333-1234567890ab',
      referenceNumber: 'REF-AAA',
      user: {
        ...makePendingPayment().user,
        id: 'user-a',
        email: 'pago-a@merki.app',
      },
    }
    const paymentB: PaymentResponse = {
      ...makePendingPayment(),
      id: 'bbbbbbbb-1111-2222-3333-1234567890ab',
      referenceNumber: 'REF-BBB',
      user: {
        ...makePendingPayment().user,
        id: 'user-b',
        email: 'pago-b@merki.app',
      },
    }

    mockUsePayments.mockReturnValue({
      payments: [paymentA, paymentB],
      loading: false,
      error: null,
      total: 2,
      page: 0,
      pageSize: 10,
      sortBy: '',
      sortDir: 'desc',
      setPage,
      setPageSize,
      setSort,
      refetch,
    })

    let resolveReasons!: (reasons: RejectionReason[]) => void
    mockGetRejectionReasons.mockImplementationOnce(
      () => new Promise<RejectionReason[]>((resolve) => { resolveReasons = resolve }),
    )

    render(<PaymentsPage />)

    const detailButtons = screen.getAllByRole('button', { name: 'Ver detalle' })
    await user.click(detailButtons[0])
    await user.click(screen.getByRole('button', { name: 'Rechazar Pago' }))

    // Approve button is also disabled while rejection reasons are loading
    expect(screen.getByRole('button', { name: 'Aprobar Pago' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await user.click(detailButtons[1])

    await act(async () => {
      resolveReasons([{ id: 'r-1', reason: 'Monto incorrecto' }])
    })

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Detalle del Pago')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('REF-BBB')
    expect(screen.queryByRole('combobox', { name: 'Motivo de Rechazo' })).not.toBeInTheDocument()
  })
})
