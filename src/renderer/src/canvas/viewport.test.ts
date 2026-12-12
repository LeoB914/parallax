import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIEWPORT,
  MAX_SCALE,
  MIN_SCALE,
  clampScale,
  gridStep,
  panBy,
  screenToWorld,
  snap,
  worldToScreen,
  zoomAt,
  zoomTo
} from './viewport'

describe('clampScale', () => {
  it('keeps the zoom within bounds', () => {
    expect(clampScale(100)).toBe(MAX_SCALE)
    expect(clampScale(0.001)).toBe(MIN_SCALE)
    expect(clampScale(1.5)).toBe(1.5)
  })

  it('catches invalid values', () => {
    expect(clampScale(Number.NaN)).toBe(1)
    expect(clampScale(Number.POSITIVE_INFINITY)).toBe(1)
  })
})

describe('zoomAt', () => {
  it('keeps the point under the pointer exactly in place', () => {
    const vp = { x: 40, y: -25, scale: 1.3 }
    const cursor = { x: 512, y: 300 }
    const before = screenToWorld(vp, cursor.x, cursor.y)

    const zoomed = zoomAt(vp, 1.4, cursor.x, cursor.y)
    const after = screenToWorld(zoomed, cursor.x, cursor.y)

    expect(after.x).toBeCloseTo(before.x, 9)
    expect(after.y).toBeCloseTo(before.y, 9)
  })

  it('stays completely unchanged at the limit', () => {
    const atMax = { x: 10, y: 20, scale: MAX_SCALE }
    expect(zoomAt(atMax, 2, 100, 100)).toEqual(atMax)

    const atMin = { x: 10, y: 20, scale: MIN_SCALE }
    expect(zoomAt(atMin, 0.5, 100, 100)).toEqual(atMin)
  })

  it('does not exceed the bounds even with large jumps', () => {
    expect(zoomAt(DEFAULT_VIEWPORT, 1000, 0, 0).scale).toBe(MAX_SCALE)
    expect(zoomAt(DEFAULT_VIEWPORT, 0.0001, 0, 0).scale).toBe(MIN_SCALE)
  })
})

describe('zoomTo', () => {
  it('hits the desired zoom', () => {
    expect(zoomTo({ x: 5, y: 5, scale: 0.5 }, 2, 100, 100).scale).toBe(2)
  })
})

describe('coordinate conversion', () => {
  it('is consistent in both directions', () => {
    const vp = { x: -120, y: 66, scale: 0.37 }
    const world = screenToWorld(vp, 640, 480)
    const screen = worldToScreen(vp, world.x, world.y)
    expect(screen.x).toBeCloseTo(640, 9)
    expect(screen.y).toBeCloseTo(480, 9)
  })
})

describe('panBy', () => {
  it('pans without touching the zoom', () => {
    expect(panBy({ x: 10, y: 10, scale: 2 }, 5, -3)).toEqual({ x: 15, y: 7, scale: 2 })
  })
})

describe('gridStep', () => {
  it('keeps the dot spacing on screen in a comfortable range', () => {
    for (const scale of [0.1, 0.25, 0.5, 0.83, 1, 1.7, 3, 5.5, 8]) {
      const px = gridStep(scale) * scale
      expect(px).toBeGreaterThanOrEqual(16)
      expect(px).toBeLessThanOrEqual(32)
    }
  })

  it('stays at the base grid at 100 %', () => {
    expect(gridStep(1)).toBe(20)
  })
})

describe('snap', () => {
  it('rounds to the grid', () => {
    expect(snap(23, 20)).toBe(20)
    expect(snap(31, 20)).toBe(40)
    expect(snap(-9, 20)).toBe(-0)
  })
})
