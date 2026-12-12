import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAllPayments } from '../services/paymentService'
import type { PaginatedPayments, PaymentResponse } from '../types/payment'
import { usePayments } from './usePayments'

vi.mock('../services/paymentService', () => ({
  getAllPayments: vi.fn(),
}))

const mockGetAllPayments = vi.mocked(getAllPayments)

function makePayment(id: string): PaymentResponse {
  return {
    id,
    userId: 'u-1',
    numberOfMonths: 1,
    referenceNumber: '123456',
    bankName: 'Banesco',
    amountBs: 15000,
    amountUsd: 300,
    priceBcv: 5000,
    identification: 'V12345678',
    isDiscount: false,
    paidAt: '2026-03-15T12:00:00Z',
    statusId: 'status-pending',
    createdAt: '2026-03-15T12:00:00Z',
    updatedAt: '2026-03-15T12:00:00Z',
    user: {
      id: 'u-1',
      email: 'user@merki.app',
      authProvider: 'email',
      isPremium: false,
      isAnonymous: false,
    },
    paymentStatus: {
      id: 'status-pending',
      name: 'pending',
      description: 'Pendiente',
    },
  }
}

describe('usePayments', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('clears loading to false when token or userId is missing', async () => {
    const { result } = renderHook(() => usePayments(null, null))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.payments).toEqual([])
    expect(result.current.error).toBeNull()
    expect(mockGetAllPayments).not.toHaveBeenCalled()
  })

  it('maps 0-based page to 1-based backend page and resets page on pageSize/sort changes', async () => {
    mockGetAllPayments.mockResolvedValue({
      items: [makePayment('pay-1')],
      total: 25,
      page: 1,
      pageSize: 10,
    })

    const { result } = renderHook(() => usePayments('tok-1', 'admin-1'))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(mockGetAllPayments).toHaveBeenCalledWith(
      'tok-1',
      'admin-1',
      { page: 1, pageSize: 10, sortBy: '', sortDir: 'desc' },
      expect.any(AbortSignal),
    )

    act(() => {
      result.current.setPage(2)
    })

    await waitFor(() => {
      expect(mockGetAllPayments).toHaveBeenLastCalledWith(
        'tok-1',
        'admin-1',
        { page: 3, pageSize: 10, sortBy: '', sortDir: 'desc' },
        expect.any(AbortSignal),
      )
    })

    act(() => {
      result.current.setPageSize(25)
    })

    await waitFor(() => {
      expect(result.current.page).toBe(0)
      expect(mockGetAllPayments).toHaveBeenLastCalledWith(
        'tok-1',
        'admin-1',
        { page: 1, pageSize: 25, sortBy: '', sortDir: 'desc' },
        expect.any(AbortSignal),
      )
    })

    act(() => {
      result.current.setPage(1)
    })
    await waitFor(() => {
      expect(result.current.page).toBe(1)
    })

    act(() => {
      result.current.setSort('amountBs', 'asc')
    })

    await waitFor(() => {
      expect(result.current.page).toBe(0)
      expect(mockGetAllPayments).toHaveBeenLastCalledWith(
        'tok-1',
        'admin-1',
        { page: 1, pageSize: 25, sortBy: 'amountBs', sortDir: 'asc' },
        expect.any(AbortSignal),
      )
    })
  })

  it('discards stale out-of-order responses and aborts previous request', async () => {
    let resolveFirst!: (val: PaginatedPayments) => void
    let resolveSecond!: (val: PaginatedPayments) => void
    const signals: AbortSignal[] = []

    mockGetAllPayments
      .mockImplementationOnce((_t, _u, _q, signal) => {
        if (signal) signals.push(signal)
        return new Promise<PaginatedPayments>((resolve) => {
          resolveFirst = resolve
        })
      })
      .mockImplementationOnce((_t, _u, _q, signal) => {
        if (signal) signals.push(signal)
        return new Promise<PaginatedPayments>((resolve) => {
          resolveSecond = resolve
        })
      })

    const { result } = renderHook(() => usePayments('tok-1', 'admin-1'))

    act(() => {
      result.current.setPage(1)
    })

    await waitFor(() => {
      expect(mockGetAllPayments).toHaveBeenCalledTimes(2)
    })

    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)

    await act(async () => {
      resolveSecond({ items: [makePayment('fresh-pay')], total: 1, page: 2, pageSize: 10 })
    })

    await waitFor(() => {
      expect(result.current.payments[0]?.id).toBe('fresh-pay')
    })

    // Resolve stale first request after second already succeeded
    await act(async () => {
      resolveFirst({ items: [makePayment('stale-pay')], total: 99, page: 1, pageSize: 10 })
    })

    expect(result.current.payments[0]?.id).toBe('fresh-pay')
    expect(result.current.total).toBe(1)
  })

  it('sets error on non-abort failure and ignores AbortError', async () => {
    mockGetAllPayments.mockRejectedValueOnce(new Error('Fallo de red'))

    const { result } = renderHook(() => usePayments('tok-1', 'admin-1'))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.error).toBe('Fallo de red')
    })

    const abortErr = new DOMException('Aborted', 'AbortError')
    mockGetAllPayments.mockRejectedValueOnce(abortErr)

    act(() => {
      result.current.refetch()
    })

    await waitFor(() => {
      expect(mockGetAllPayments).toHaveBeenCalledTimes(2)
    })
    expect(result.current.error).toBeNull()
  })
})
