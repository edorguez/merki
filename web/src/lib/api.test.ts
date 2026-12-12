import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiGet, apiPut, setUnauthorizedHandler } from './api'

describe('api client', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
    vi.restoreAllMocks()
  })

  it('sends Authorization, X-User-ID, and signal on apiGet', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const controller = new AbortController()

    const result = await apiGet<{ ok: boolean }>('/payments', 'tok-123', 'usr-456', {
      signal: controller.signal,
    })

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/payments$/),
      expect.objectContaining({
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-123',
          'X-User-ID': 'usr-456',
        },
        body: undefined,
        signal: controller.signal,
      }),
    )
  })

  it('serializes JSON body on apiPut', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ updated: true }), { status: 200 }),
    )

    const result = await apiPut<{ updated: boolean }>(
      '/payments/1',
      'tok-123',
      'usr-456',
      { statusId: 'approved' },
    )

    expect(result).toEqual({ updated: true })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/payments\/1$/),
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ statusId: 'approved' }),
      }),
    )
  })

  it('throws ApiError with server message and status on non-OK JSON response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Pago no encontrado' }), { status: 404 }),
    )

    await expect(apiGet('/payments/missing')).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Pago no encontrado',
      status: 404,
    })
  })

  it('falls back to Spanish "Error del servidor" when error response has no message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('not-json', { status: 500, statusText: '' }),
    )

    let caught: unknown
    try {
      await apiGet('/payments')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(500)
    expect((caught as ApiError).message).toBe('Error del servidor')
  })

  it('invokes unauthorizedHandler on 401 and 403 responses', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Prohibido' }), { status: 403 }),
      )

    await expect(apiGet('/payments', 'tok')).rejects.toMatchObject({ status: 401 })
    await expect(apiGet('/payments', 'tok')).rejects.toMatchObject({ status: 403 })
    expect(onUnauthorized).toHaveBeenCalledTimes(2)
  })

  it('skips unauthorizedHandler when skipUnauthorizedHandler is true', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'No autorizado' }), { status: 401 }),
    )

    await expect(
      apiGet('/auth/me', 'tok', 'usr', { skipUnauthorizedHandler: true }),
    ).rejects.toMatchObject({ status: 401 })
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})
