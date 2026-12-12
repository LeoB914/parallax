import type { ReactNode } from 'react'
import type { Attrs, ElementId, ModelDocument, ModelEdge, ModelNode, Point, Rect } from '../model/types'
import type { LanguageId } from '../state/languages'

/**
 * A language pack bundles everything that makes up a modelling language:
 * which elements exist, what they look like, how large they are by default
 * and what may be connected to what.
 *
 * The core only knows this interface. EPC, Petri nets, ERM and UML are each
 * just another pack -- without a single line in the core.
 */

export interface ShapeDefinition {
  /** Full name as shown in the properties panel. */
  label: string
  /**
   * Shorter version for the palette. Space is tight there, and labels broken
   * in the middle of a word look like a makeshift.
   */
  shortLabel?: string
  defaultSize: { width: number; height: number }
  /** Attributes a newly placed element receives. */
  defaultAttrs?: Attrs
  keepsAspect?: boolean
  resizable?: boolean
  /**
   * Where the label sits. `none` means: the shape draws it itself -- for pools
   * the name stands vertically in the header band.
   */
  labelPlacement: 'inside' | 'below' | 'none'
  /**
   * Draws the shape in its own coordinate system: origin top left, extent
   * `node.width` x `node.height`. The canvas translates.
   *
   * The document is passed along because some shapes depend on their
   * surroundings: a start event in an event subprocess is drawn dashed, the
   * same one at the top level is not.
   */
  render: (node: ModelNode, doc: ModelDocument) => ReactNode
  /**
   * Version for the palette, in case the scaled-down shape is no longer
   * legible there. Activities need this: their type symbol sits in the corner
   * of a 100x80 shape and shrinks to a few pixels when scaled down -- eight
   * task types would then all look the same.
   *
   * `box` is the edge length of the square icon field.
   */
  paletteRender?: (box: number) => ReactNode
}

export interface EdgeDefinition {
  label: string
  /** SVG marker id for the arrowhead. */
  marker: string
  /** Marker at the source, e.g. the circle of the message flow. */
  startMarker?: string
  dashed?: boolean
  dotted?: boolean
}

export interface PaletteGroup {
  title: string
  types: readonly string[]
}

/**
 * A variant of a palette type.
 *
 * BPMN needs this because a start event takes one of seven representations
 * depending on its event definition. Without this path the 63 events would
 * only be reachable through the properties panel -- practically impossible
 * to find.
 */
export interface PaletteVariant {
  key: string
  label: string
  attrs: Attrs
  /** Section heading in the picker, e.g. "non-interrupting". */
  group?: string
}

export interface ConnectVerdict {
  ok: boolean
  reason?: string
}

/** A finding of the semantic validation. */
export interface Problem {
  severity: 'error' | 'warning'
  elementId: ElementId
  message: string
}

/** What the model properties need to work. */
export interface DocumentPropertyContext {
  doc: ModelDocument
  setAttrs: (attrs: Attrs, label: string) => void
}

/** What a property field needs to work. */
export interface PropertyContext {
  element: ModelNode | ModelEdge
  doc: ModelDocument
  /**
   * Sets attributes. `coalesceKey` merges consecutive changes of the same
   * property into one history step.
   */
  setAttrs: (attrs: Attrs, label: string, coalesceKey?: string) => void
  /**
   * Changes the kind of the element -- in UML e.g. from association to
   * inheritance. That is not a property but the type itself.
   */
  setType?: (type: string) => void
  /**
   * Changes the size of the element. UML classes need this: their height
   * follows from the number of attributes and operations, and a class with
   * half of it cut off would be useless.
   */
  resizeTo?: (width: number, height: number) => void
}

/** State of a simulation. For Petri nets the marking per place. */
export type SimulationState = Readonly<Record<string, number>>

/**
 * Executable semantics of a notation.
 *
 * Not every language has one -- BPMN and EPC describe processes without
 * defining them. A Petri net, on the other hand, can be fired, and that is
 * how the other notations can later be checked.
 */
export interface SimulationSupport {
  /** Initial state from the document. */
  initial: (doc: ModelDocument) => SimulationState
  /** What can fire now? */
  enabled: (doc: ModelDocument, state: SimulationState) => string[]
  /** Execute one step. */
  fire: (doc: ModelDocument, state: SimulationState, id: string) => SimulationState
  /** Display attributes per node -- does not change the model. */
  overlay: (doc: ModelDocument, state: SimulationState, enabled: readonly string[]) => Record<string, Attrs>
  /** Short summary of the state for the toolbar. */
  summary: (doc: ModelDocument, state: SimulationState, enabled: readonly string[]) => string
}

export interface LanguagePack {
  id: LanguageId
  shapes: Readonly<Record<string, ShapeDefinition>>
  edges: Readonly<Record<string, EdgeDefinition>>
  defaultEdgeType: string
  /**
   * Usual reading direction of the notation. Decides how edges are routed
   * when two elements lie diagonally to each other.
   */
  flowDirection: 'horizontal' | 'vertical'
  paletteGroups: readonly PaletteGroup[]
  /**
   * Palette depending on the document. UML needs this: a sequence diagram and
   * a class diagram share a language pack but not a single shape.
   */
  paletteGroupsFor?: (doc: ModelDocument) => readonly PaletteGroup[]
  /** May these be connected -- and if not, why not? */
  canConnect: (doc: ModelDocument, source: ModelNode, target: ModelNode, edgeType: string) => ConnectVerdict
  /** Determines the connection type from both ends. */
  inferEdgeType: (doc: ModelDocument, source: ModelNode, target: ModelNode) => string
  /** Suggested label for a new element. */
  defaultName: (type: string) => string
  /** Variants of a palette type; empty if there is only one. */
  variantsOf: (type: string) => readonly PaletteVariant[]
  /**
   * Variants of a whole model that can be chosen right when it is created.
   * UML needs this: the diagram type decides half the application, and
   * having to look for it in the model properties afterwards would be a
   * detour.
   */
  documentVariants?: readonly PaletteVariant[]
  /** Label of an edge, e.g. the weight in a Petri net. */
  edgeLabel?: (edge: ModelEdge, doc: ModelDocument) => string
  /**
   * Different markers at the edge ends -- the inhibitor arc in the Petri net,
   * the crow's foot symbols in the ERM. Both ends, because for undirected
   * edges it is not fixed at which end the symbol is needed.
   */
  edgeMarkers?: (edge: ModelEdge, doc: ModelDocument) => { start?: string; end?: string }
  /** Where the edge label sits. In the ERM it belongs at the entity end. */
  edgeLabelAnchor?: (edge: ModelEdge, doc: ModelDocument) => 'middle' | 'source' | 'target'
  /**
   * Labels at both ends -- the multiplicities in UML. They come in addition to
   * the centred label, not instead of it.
   */
  edgeEndLabels?: (edge: ModelEdge, doc: ModelDocument) => { start?: string; end?: string }
  /**
   * Custom edge routing. A sequence diagram needs it: messages run
   * horizontally at a fixed height from lifeline to lifeline, not
   * orthogonally around boxes.
   */
  routeEdge?: (doc: ModelDocument, edge: ModelEdge, source: Rect, target: Rect) => Point[] | null
  /**
   * Initial attributes of a newly drawn edge. `at` is the point where it was
   * released -- in the sequence diagram it sets the height of the message.
   */
  onConnect?: (doc: ModelDocument, source: ModelNode, target: ModelNode, at: Point) => Attrs
  /** Executable semantics, if the notation has any. */
  simulation?: SimulationSupport
  /**
   * Does this element contain other elements? Pools, lanes and expanded
   * subprocesses do -- the whole pool semantics depends on it.
   */
  isContainer: (node: ModelNode) => boolean
  /** Can an element of this type be attached to the element? */
  canAttach: (host: ModelNode, childType: string) => boolean
  /** Does this type lie behind all others? (pools, lanes, groups) */
  isBackdrop: (type: string) => boolean
  /** Semantic validation of the whole model. */
  validate: (doc: ModelDocument) => Problem[]
  /** Language-specific fields in the properties panel. */
  renderProperties: (ctx: PropertyContext) => ReactNode
  /** Fields that concern the whole model -- e.g. the notation. */
  renderDocumentProperties?: (ctx: DocumentPropertyContext) => ReactNode
}

export function shapeOf(pack: LanguagePack, type: string): ShapeDefinition | undefined {
  return pack.shapes[type]
}
