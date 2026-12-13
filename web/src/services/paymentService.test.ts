import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiGet, apiPut } from '../lib/api'
import {
  getAllPayments,
  getRejectionReasons,
  updatePaymentStatus,
} from './paymentService'
import type { PaginatedPayments, PaymentResponse, RejectionReason } from '../types/payment'

vi.mock('../lib/api', () => ({
  apiGet: vi.fn(),
  apiPut: vi.fn(),
}))

const mockApiGet = vi.mocked(apiGet)
const mockApiPut = vi.mocked(apiPut)

describe('paymentService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getAllPayments', () => {
    it('encodes query parameters and forwards AbortSignal', async () => {
      const payload: PaginatedPayments = { items: [], total: 0, page: 2, pageSize: 25 }
      mockApiGet.mockResolvedValueOnce({ success: true, data: payload })
      const controller = new AbortController()

      const result = await getAllPayments(
        'tok-1',
        'usr-1',
        { page: 2, pageSize: 25, sortBy: 'paidAt', sortDir: 'asc' },
        controller.signal,
      )

      expect(result).toEqual(payload)
      expect(mockApiGet).toHaveBeenCalledWith(
        '/payments?page=2&pageSize=25&sortBy=paidAt&sortDir=asc',
        'tok-1',
        'usr-1',
        { signal: controller.signal },
      )
    })

    it('omits query string when no query options are provided', async () => {
      const payload: PaginatedPayments = { items: [], total: 0, page: 1, pageSize: 10 }
      mockApiGet.mockResolvedValueOnce({ success: true, data: payload })

      await getAllPayments('tok-1', 'usr-1')

      expect(mockApiGet).toHaveBeenCalledWith('/payments', 'tok-1', 'usr-1', undefined)
    })

    it('throws Spanish error when response has success: false', async () => {
      mockApiGet.mockResolvedValueOnce({ success: false, data: null })

      await expect(getAllPayments('tok-1', 'usr-1')).rejects.toThrow('Error al cargar pagos')
    })
  })

  describe('updatePaymentStatus', () => {
    it('calls apiPut with payload and signal and returns updated payment', async () => {
      const payment = { id: 'pay-1' } as PaymentResponse
      mockApiPut.mockResolvedValueOnce({ success: true, data: payment })
      const controller = new AbortController()

      const result = await updatePaymentStatus(
        'tok-1',
        'usr-1',
        'pay-1',
        { statusId: 'st-2', rejectionReasonId: 'r-1', rejectionMessage: 'Comprobante ilegible' },
        controller.signal,
      )

      expect(result).toEqual(payment)
      expect(mockApiPut).toHaveBeenCalledWith(
        '/payments/pay-1',
        'tok-1',
        'usr-1',
        { statusId: 'st-2', rejectionReasonId: 'r-1', rejectionMessage: 'Comprobante ilegible' },
        { signal: controller.signal },
      )
    })

    it('throws Spanish error when update returns success: false', async () => {
      mockApiPut.mockResolvedValueOnce({ success: false, data: null })

      await expect(
        updatePaymentStatus('tok-1', 'usr-1', 'pay-1', { statusId: 'st-2' }),
      ).rejects.toThrow('Error al actualizar pago')
    })
  })

  describe('getRejectionReasons', () => {
    it('fetches rejection reasons and forwards signal', async () => {
      const reasons: RejectionReason[] = [{ id: 'r-1', reason: 'Referencia inválida' }]
      mockApiGet.mockResolvedValueOnce({ success: true, data: reasons })
      const controller = new AbortController()

      const result = await getRejectionReasons('tok-1', 'usr-1', controller.signal)

      expect(result).toEqual(reasons)
      expect(mockApiGet).toHaveBeenCalledWith(
        '/rejection-reasons',
        'tok-1',
        'usr-1',
        { signal: controller.signal },
      )
    })

    it('throws Spanish error when rejection reasons returns success: false', async () => {
      mockApiGet.mockResolvedValueOnce({ success: false, data: null })

      await expect(getRejectionReasons('tok-1', 'usr-1')).rejects.toThrow(
        'Error al cargar motivos de rechazo',
      )
    })
  })
})
