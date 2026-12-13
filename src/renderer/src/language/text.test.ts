import { describe, expect, it } from 'vitest'
import { fitText, wrapText } from './text'

describe('wrapText', () => {
  it('keeps short text on one line', () => {
    expect(wrapText('Check', 100, 12)).toEqual(['Check'])
  })

  it('wraps at word boundaries', () => {
    const lines = wrapText('Check and approve the order', 90, 12)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).toBe('Check and approve the order')
  })

  it('hard-breaks overlong single words', () => {
    const lines = wrapText('Antidisestablishmentarianism', 60, 12)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines[0]).toMatch(/‐$/)
  })

  it('truncates after the maximum number of lines with an ellipsis', () => {
    const lines = wrapText('one two three four five six seven eight nine ten eleven twelve', 50, 12, 2)
    expect(lines).toHaveLength(2)
    expect(lines[1]).toMatch(/…$/)
  })

  it('returns nothing for empty text', () => {
    expect(wrapText('   ', 100, 12)).toEqual([])
  })
})

describe('wrapText on tiny widths', () => {
  it('ends for a width of a single character', () => {
    const lines = wrapText('Approve order', 1, 12, 4)
    expect(lines).toHaveLength(4)
    expect(lines.every((l) => l.length <= 1)).toBe(true)
  })

  it('stops early for long words', () => {
    expect(wrapText('x'.repeat(100_000), 1, 12, 3)).toHaveLength(3)
  })
})

describe('fitText', () => {
  it('keeps the full size when the text fits', () => {
    expect(fitText('Check order', 128, 52, 12)).toEqual({ lines: ['Check order'], fontSize: 12 })
  })

  it('uses more lines when the element grows taller', () => {
    const text = 'Check and approve the incoming customer order today'
    expect(fitText(text, 60, 120, 12).lines.length).toBeGreaterThan(fitText(text, 60, 30, 12).lines.length)
  })

  it('shrinks the font before cutting the text off', () => {
    const fitted = fitText('Check and approve the order', 80, 30, 12)
    expect(fitted.fontSize).toBeLessThan(12)
    expect(fitted.lines.join(' ')).toBe('Check and approve the order')
  })

  it('survives the smallest element', () => {
    const fitted = fitText('Approve order', 12, 16, 12)
    expect(fitted.fontSize).toBe(8)
    expect(fitted.lines.length).toBeGreaterThan(0)
  })
})
