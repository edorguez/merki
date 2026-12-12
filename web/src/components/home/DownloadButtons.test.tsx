import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appStoreDeepLinks, appStoreUrls } from '../../constants/home/content'
import { DownloadButtons } from './DownloadButtons'

function mockNavigator(userAgent: string, maxTouchPoints = 0) {
  Object.defineProperty(window.navigator, 'userAgent', {
    configurable: true,
    value: userAgent,
  })
  Object.defineProperty(window.navigator, 'maxTouchPoints', {
    configurable: true,
    value: maxTouchPoints,
  })
}

function mockLocation() {
  const locationMock = { href: 'https://somosmerki.app/' }
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: locationMock,
  })
  return locationMock
}

describe('DownloadButtons', () => {
  const originalLocation = window.location

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    })
    vi.restoreAllMocks()
  })

  it('renders App Store and Google Play links with web URLs and does not hijack on desktop', () => {
    mockNavigator('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)
    const loc = mockLocation()

    render(<DownloadButtons />)

    const iosLink = screen.getByRole('link', { name: 'App Store' })
    const androidLink = screen.getByRole('link', { name: 'Google Play' })

    expect(iosLink).toHaveAttribute('href', appStoreUrls.ios)
    expect(androidLink).toHaveAttribute('href', appStoreUrls.android)

    fireEvent.click(iosLink)
    fireEvent.click(androidLink)
    expect(loc.href).toBe('https://somosmerki.app/')
  })

  it('opens iOS deep link on iPhone user agent', () => {
    mockNavigator('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5)
    const loc = mockLocation()

    render(<DownloadButtons />)

    fireEvent.click(screen.getByRole('link', { name: 'App Store' }))
    expect(loc.href).toBe(appStoreDeepLinks.ios)
  })

  it('detects iPadOS 13+ desktop Safari UA with touch points and opens iOS deep link', () => {
    mockNavigator('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5)
    const loc = mockLocation()

    render(<DownloadButtons />)

    fireEvent.click(screen.getByRole('link', { name: 'App Store' }))
    expect(loc.href).toBe(appStoreDeepLinks.ios)
  })

  it('opens Android intent deep link on Android user agent', () => {
    mockNavigator('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5)
    const loc = mockLocation()

    render(<DownloadButtons />)

    fireEvent.click(screen.getByRole('link', { name: 'Google Play' }))
    expect(loc.href).toBe(appStoreDeepLinks.android)
  })
})
