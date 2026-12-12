import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useReducedMotion } from './useReducedMotion'

describe('useReducedMotion', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads initial media query match, reacts to change events, and cleans up listener on unmount', () => {
    let changeHandler: ((e: MediaQueryListEvent) => void) | null = null
    const addEventListener = vi.fn((event: string, cb: (e: MediaQueryListEvent) => void) => {
      if (event === 'change') changeHandler = cb
    })
    const removeEventListener = vi.fn()

    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener,
      removeEventListener,
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList)

    const { result, unmount } = renderHook(() => useReducedMotion())

    expect(result.current).toBe(true)
    expect(addEventListener).toHaveBeenCalledWith('change', expect.any(Function))

    act(() => {
      changeHandler?.({ matches: false } as MediaQueryListEvent)
    })
    expect(result.current).toBe(false)

    unmount()
    expect(removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  })
})
