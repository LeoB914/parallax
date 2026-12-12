import { describe, expect, it } from 'vitest'
import { wrapText } from './text'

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
