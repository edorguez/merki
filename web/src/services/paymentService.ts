import { apiGet, apiPut } from '../lib/api'
import type { ApiResponse, PaymentResponse, PaginatedPayments, RejectionReason } from '../types/payment'

export interface PaymentsQuery {
  page?: number
  pageSize?: number
  sortBy?: string
  sortDir?: 'asc' | 'desc'
}

export async function getAllPayments(
  sessionToken: string,
  userId?: string,
  query?: PaymentsQuery,
  signal?: AbortSignal,
): Promise<PaginatedPayments> {
  const params = new URLSearchParams()
  if (query?.page) params.set('page', String(query.page))
  if (query?.pageSize) params.set('pageSize', String(query.pageSize))
  if (query?.sortBy) params.set('sortBy', query.sortBy)
  if (query?.sortDir) params.set('sortDir', query.sortDir)

  const qs = params.toString()
  const path = `/payments${qs ? `?${qs}` : ''}`

  const result = await apiGet<ApiResponse<PaginatedPayments>>(
    path,
    sessionToken,
    userId,
    signal ? { signal } : undefined,
  )
  if (!result.success) throw new Error('Error al cargar pagos')
  return result.data
}

export async function updatePaymentStatus(
  sessionToken: string,
  userId: string,
  paymentId: string,
  payload: { statusId: string; rejectionReasonId?: string | null; rejectionMessage?: string | null },
  signal?: AbortSignal,
): Promise<PaymentResponse> {
  const result = await apiPut<ApiResponse<PaymentResponse>>(
    `/payments/${encodeURIComponent(paymentId)}`,
    sessionToken,
    userId,
    payload,
    signal ? { signal } : undefined,
  )
  if (!result.success) throw new Error('Error al actualizar pago')
  return result.data
}

export async function getRejectionReasons(
  sessionToken: string,
  userId: string,
  signal?: AbortSignal,
): Promise<RejectionReason[]> {
  const result = await apiGet<ApiResponse<RejectionReason[]>>(
    '/rejection-reasons',
    sessionToken,
    userId,
    signal ? { signal } : undefined,
  )
  if (!result.success) throw new Error('Error al cargar motivos de rechazo')
  return result.data
}
