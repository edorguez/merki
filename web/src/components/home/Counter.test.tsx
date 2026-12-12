import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Counter } from './Counter'

describe('Counter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders target immediately with accessible aria-label when prefers-reduced-motion is enabled', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList)

    render(<Counter target={100} suffix="%" />)

    const counterEl = screen.getByLabelText('100%')
    expect(counterEl).toHaveTextContent('100%')
  })

  it('animates via IntersectionObserver + requestAnimationFrame and cancels rAF on unmount', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList)

    let ioCallback: IntersectionObserverCallback | null = null
    const disconnectSpy = vi.fn()
    const observeSpy = vi.fn()

    class TestIO implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = ''
      readonly thresholds: ReadonlyArray<number> = []
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb
      }
      observe = observeSpy
      unobserve = vi.fn()
      disconnect = disconnectSpy
      takeRecords = vi.fn(() => [])
    }
    vi.stubGlobal('IntersectionObserver', TestIO)

    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    let nextRafId = 0
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      nextRafId += 1
      rafQueue.push({ id: nextRafId, cb })
      return nextRafId
    })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    const { unmount } = render(<Counter target={50} suffix="+" duration={1000} />)

    expect(screen.getByLabelText('50+')).toHaveTextContent('0+')
    expect(observeSpy).toHaveBeenCalledTimes(1)

    // Trigger intersection
    act(() => {
      ioCallback?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )
    })

    // Step halfway through animation
    expect(rafQueue.length).toBeGreaterThan(0)
    const firstFrame = rafQueue.shift()!
    act(() => {
      now = 1500
      firstFrame.cb(1500)
    })

    // Should have scheduled next frame since progress < 1
    expect(rafQueue.length).toBe(1)
    const pendingId = rafQueue[0].id

    unmount()
    expect(disconnectSpy).toHaveBeenCalled()
    expect(cancelSpy).toHaveBeenCalledWith(pendingId)
  })
})
