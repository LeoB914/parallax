/**
 * The viewport onto the canvas.
 *
 * Two coordinate systems are kept strictly apart:
 *  - World coordinates: where an element lies in the model. Never change when zooming.
 *  - Screen coordinates: where it currently appears in the window.
 *
 * All functions here are pure -- same input, same output, no side effects.
 * That makes them testable without a running window.
 */

export interface Viewport {
  /** Pan offset in screen pixels. */
  x: number
  y: number
  /** Magnification. 1 = 100 %. */
  scale: number
}

export const MIN_SCALE = 0.1
export const MAX_SCALE = 8
export const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, scale: 1 }

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { ...vp, x: vp.x + dx, y: vp.y + dy }
}

/**
 * Zooms around a fixed screen point -- the point under the pointer stays
 * exactly in place. Precisely this behaviour makes zooming feel direct
 * instead of the content sliding away under the pointer.
 */
export function zoomAt(vp: Viewport, factor: number, screenX: number, screenY: number): Viewport {
  const next = clampScale(vp.scale * factor)
  // At the limit the offset must not change any more, otherwise the image
  // drifts away when zooming further.
  if (next === vp.scale) return vp
  const ratio = next / vp.scale
  return {
    scale: next,
    x: screenX - (screenX - vp.x) * ratio,
    y: screenY - (screenY - vp.y) * ratio
  }
}

/** Sets a specific magnification, centred on a screen point. */
export function zoomTo(vp: Viewport, scale: number, screenX: number, screenY: number): Viewport {
  return zoomAt(vp, clampScale(scale) / vp.scale, screenX, screenY)
}

export function screenToWorld(vp: Viewport, screenX: number, screenY: number): { x: number; y: number } {
  return { x: (screenX - vp.x) / vp.scale, y: (screenY - vp.y) / vp.scale }
}

export function worldToScreen(vp: Viewport, worldX: number, worldY: number): { x: number; y: number } {
  return { x: worldX * vp.scale + vp.x, y: worldY * vp.scale + vp.y }
}

/**
 * Chooses the grid spacing so the dots on screen are always comfortably far
 * apart -- no matter how far zoomed. Zooming out makes the grid coarser,
 * zooming in finer, in steps of two.
 */
export function gridStep(scale: number, base = 20, minPx = 16, maxPx = 32): number {
  let step = base
  let guard = 0
  while (step * scale < minPx && guard++ < 64) step *= 2
  guard = 0
  while (step * scale > maxPx && guard++ < 64) step /= 2
  return step
}

/** Rounds a world value to the grid. Used for snapping elements since M1. */
export function snap(value: number, step: number): number {
  return Math.round(value / step) * step
}
