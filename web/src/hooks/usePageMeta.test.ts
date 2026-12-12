import { createElement, type ReactNode } from 'react'
import { renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePageMeta } from './usePageMeta'

function createWrapper(initialEntry: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(MemoryRouter, { initialEntries: [initialEntry] }, children)
  }
}

describe('usePageMeta', () => {
  beforeEach(() => {
    document.title = ''
    document.head.innerHTML = ''
  })

  it('sets document.title, creates missing meta tags with proper name/property attributes, and sets canonical link', () => {
    renderHook(
      () => usePageMeta('Privacidad | Merki', 'Política de privacidad de Merki'),
      { wrapper: createWrapper('/privacy') },
    )

    expect(document.title).toBe('Privacidad | Merki')

    const canonical = document.head.querySelector('link[rel="canonical"]')
    expect(canonical?.getAttribute('href')).toBe('https://somosmerki.app/privacy')

    const ogTitle = document.head.querySelector('meta[property="og:title"]')
    expect(ogTitle?.getAttribute('content')).toBe('Privacidad | Merki')

    const twitterTitle = document.head.querySelector('meta[name="twitter:title"]')
    expect(twitterTitle?.getAttribute('content')).toBe('Privacidad | Merki')

    const description = document.head.querySelector('meta[name="description"]')
    expect(description?.getAttribute('content')).toBe('Política de privacidad de Merki')

    const ogDescription = document.head.querySelector('meta[property="og:description"]')
    expect(ogDescription?.getAttribute('content')).toBe('Política de privacidad de Merki')

    const twitterDescription = document.head.querySelector('meta[name="twitter:description"]')
    expect(twitterDescription?.getAttribute('content')).toBe('Política de privacidad de Merki')

    // Ensure no tagless <meta> elements exist
    const allMetas = Array.from(document.head.querySelectorAll('meta'))
    expect(allMetas.every((m) => m.hasAttribute('name') || m.hasAttribute('property'))).toBe(true)
  })

  it('updates existing meta tags in-place without duplicating and honors explicit canonicalPath', () => {
    const { rerender } = renderHook(
      ({ title, canonicalPath }: { title: string; canonicalPath?: string }) =>
        usePageMeta(title, undefined, canonicalPath),
      {
        initialProps: { title: 'Inicio | Merki', canonicalPath: '/' },
        wrapper: createWrapper('/'),
      },
    )

    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://somosmerki.app/',
    )

    rerender({ title: 'Contacto | Merki', canonicalPath: '/contact' })

    expect(document.title).toBe('Contacto | Merki')
    expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://somosmerki.app/contact',
    )
    expect(document.head.querySelectorAll('meta[property="og:title"]')).toHaveLength(1)
    expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      'Contacto | Merki',
    )
  })
})
