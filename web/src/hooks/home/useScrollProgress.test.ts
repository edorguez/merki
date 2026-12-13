import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useScrollProgress } from './useScrollProgress'

describe('useScrollProgress', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('updates transform: scaleX(...) on scroll (never width) and cleans up listener + rAF', () => {
    const bar = document.createElement('div')
    const barRef = { current: bar }

    let rafId = 0
    const queuedCallbacks = new Map<number, FrameRequestCallback>()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafId += 1
      queuedCallbacks.set(rafId, cb)
      return rafId
    })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      queuedCallbacks.delete(id)
    })

    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    })
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 1000,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 500,
    })

    const { unmount } = renderHook(() => useScrollProgress(barRef))

    // Execute initial rAF
    for (const cb of queuedCallbacks.values()) cb(0)
    queuedCallbacks.clear()

    expect(bar.style.transform).toBe('scaleX(0.5)')
    expect(bar.style.width).toBe('')

    // Scroll to bottom and trigger rapid scroll events to verify previous rAF cancellation
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 1000 })
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('scroll'))

    expect(cancelSpy).toHaveBeenCalled()
    for (const cb of queuedCallbacks.values()) cb(0)
    expect(bar.style.transform).toBe('scaleX(1)')

    unmount()
    expect(cancelSpy).toHaveBeenCalledWith(rafId)
  })
})
