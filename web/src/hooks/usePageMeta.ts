import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const SITE_URL = 'https://somosmerki.app'

function upsertMeta(attrKey: 'name' | 'property', attrValue: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrKey}="${attrValue}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attrKey, attrValue)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

/**
 * Sets the document title, description and canonical URL for a page.
 * Used on SPA routes so each page exposes its own meta tags to crawlers.
 */
export function usePageMeta(title: string, description?: string, canonicalPath?: string) {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = title

    const path = canonicalPath ?? pathname
    upsertCanonical(`${SITE_URL}${path === '/' ? '/' : path}`)

    upsertMeta('property', 'og:title', title)
    upsertMeta('name', 'twitter:title', title)

    if (description) {
      upsertMeta('name', 'description', description)
      upsertMeta('property', 'og:description', description)
      upsertMeta('name', 'twitter:description', description)
    }
  }, [title, description, canonicalPath, pathname])
}
