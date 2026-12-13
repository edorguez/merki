import { describe, expect, it } from 'vitest'
import { formatAmount, formatDate, monthsLabel } from './format'

describe('format utilities', () => {
  describe('formatAmount', () => {
    it('formats 0 cents as Bs. 0,00', () => {
      expect(formatAmount(0)).toBe('Bs. 0,00')
    })

    it('formats 1 cent as Bs. 0,01', () => {
      expect(formatAmount(1)).toBe('Bs. 0,01')
    })

    it('divides BIGINT cents by 100 (15000 -> Bs. 150,00)', () => {
      expect(formatAmount(15000)).toBe('Bs. 150,00')
    })

    it('formats large totals with es-VE grouping and decimal comma', () => {
      expect(formatAmount(123456789)).toBe('Bs. 1.234.567,89')
    })

    it('formats negative cents preserving minus sign', () => {
      expect(formatAmount(-500)).toBe('Bs. -5,00')
    })
  })

  describe('formatDate', () => {
    it('formats ISO timestamps in Spanish without trailing month period', () => {
      const formatted = formatDate('2026-03-15T12:00:00Z')
      expect(formatted).not.toContain('.')
      expect(formatted).toContain('2026')
      expect(formatted).toContain('15')
    })
  })

  describe('monthsLabel', () => {
    it('returns singular for 1 month', () => {
      expect(monthsLabel(1)).toBe('1 mes')
    })

    it('returns plural for multiple months', () => {
      expect(monthsLabel(3)).toBe('3 meses')
      expect(monthsLabel(12)).toBe('12 meses')
    })
  })
})
