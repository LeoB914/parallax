import type { LanguageId } from '../state/languages'

/**
 * The language-neutral document model.
 *
 * The core does not know a single BPMN rule. It knows nodes, edges, nesting,
 * attachment and drawing order -- none of the five languages needs more.
 * What a `bpmn:StartEvent` means is known only to the respective language
 * pack.
 *
 * The design follows the requirements in docs/bpmn-2.0-elements.md,
 * section 10.
 */

export type NodeId = string
export type EdgeId = string
export type ElementId = NodeId | EdgeId

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Free-form properties of an element.
 *
 * Deliberately not a fixed enum: a BPMN event derives its appearance from
 * `eventDefinitions`, `isInterrupting` and `parallelMultiple`. A type
 * `StartMessageEvent` would miss that combinatorics.
 *
 * The value `undefined` deletes a key (see setAttrs).
 */
export type Attrs = Readonly<Record<string, unknown>>

export interface ModelNode {
  id: NodeId
  /** Language-specific type, e.g. 'bpmn:StartEvent'. */
  type: string
  x: number
  y: number
  width: number
  height: number
  /** Containment: subprocess, pool. `null` = top level. */
  parent: NodeId | null
  /** Attachment: boundary event on an activity. Moves and dies with it. */
  attachedTo: NodeId | null
  attrs: Attrs
}

export interface ModelEdge {
  id: EdgeId
  type: string
  source: NodeId
  target: NodeId
  /** Waypoints between source and target, without the docking points themselves. */
  waypoints: readonly Point[]
  attrs: Attrs
}

export interface ModelDocument {
  language: LanguageId
  /**
   * Properties of the model itself, not of single elements.
   *
   * An ERM, for example, is read in Chen, min-max or crow's foot notation --
   * that is a property of the diagram, not of a box in it. Without this place
   * such a thing would have to be hidden in a special node.
   */
  attrs: Attrs
  nodes: Readonly<Record<NodeId, ModelNode>>
  edges: Readonly<Record<EdgeId, ModelEdge>>
  /** Drawing order of the nodes. Further back = further on top. */
  nodeOrder: readonly NodeId[]
  /** Drawing order of the edges. Edges always lie beneath the nodes. */
  edgeOrder: readonly EdgeId[]
}

export function emptyDocument(language: LanguageId): ModelDocument {
  return { language, attrs: {}, nodes: {}, edges: {}, nodeOrder: [], edgeOrder: [] }
}

export function rectOf(node: ModelNode): Rect {
  return { x: node.x, y: node.y, width: node.width, height: node.height }
}
