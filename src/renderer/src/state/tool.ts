import type { Attrs } from '../model/types'

/**
 * The selected tool: what is created by the next click on the canvas.
 *
 * Deliberately type *and* attributes: in BPMN only the combination decides
 * whether a start event becomes a message, timer or signal event. The same
 * holds for user-defined elements.
 */
export interface Tool {
  type: string
  attrs: Attrs
  /** Display name, e.g. "Start · Message". */
  label: string
}

export function toolsEqual(a: Tool | null, b: Tool | null): boolean {
  if (a === b) return true
  if (!a || !b || a.type !== b.type) return false
  const keysA = Object.keys(a.attrs)
  const keysB = Object.keys(b.attrs)
  return keysA.length === keysB.length && keysA.every((k) => a.attrs[k] === b.attrs[k])
}
