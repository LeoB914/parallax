import { attachHostAt, containerAt, snapToBorder } from '../canvas/containment'
import { type Command, ModelError, execute } from '../model/commands'
import { deleteElements, expandDependents, makeEdge, makeNode, moveNodes } from '../model/edits'
import type { Attrs, ModelDocument, NodeId, Rect } from '../model/types'
import type { LanguagePack } from '../language/types'

/**
 * AI editing of a model.
 *
 * An AI (via MCP, see main/mcp.ts) gets no access to the document but
 * describes changes as a list of simple operations. They are turned into
 * the same commands the canvas produces -- bundled into a single step that
 * one undo reverts completely.
 *
 * Everything here is pure and testable without a window.
 */

/** Must match the edit_model schema in main/mcp.ts. */
export interface AiOperation {
  op: string
  /** add_node: freely chosen name through which later operations address the new element. */
  ref: string | null
  /** update, delete, move: id of an existing element or a ref. */
  id: string | null
  type: string | null
  /** Variant of a type, e.g. the event definition -- key from get_model. */
  variant: string | null
  label: string | null
  x: number | null
  y: number | null
  source: string | null
  target: string | null
}

/**
 * Normalises an operation coming from a foreign program. Missing or wrongly
 * typed values become null -- otherwise e.g. a missing `label` on update
 * would delete the existing label.
 */
export function normalizeOperation(raw: unknown): AiOperation {
  const o = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : null)
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : null)
  return {
    op: str('op') ?? '',
    ref: str('ref'),
    id: str('id'),
    type: str('type'),
    variant: str('variant'),
    label: str('label'),
    x: num('x'),
    y: num('y'),
    source: str('source'),
    target: str('target')
  }
}

function nameOf(attrs: Attrs): string {
  return typeof attrs['name'] === 'string' ? attrs['name'] : ''
}

/** What the language knows: element types with size and variants, edge types. */
export function describeLanguage(pack: LanguagePack) {
  return {
    flow_direction: pack.flowDirection === 'horizontal' ? 'left-to-right' : 'top-to-bottom',
    node_types: Object.entries(pack.shapes).map(([type, s]) => {
      const variants = pack.variantsOf(type).map((v) => ({ key: v.key, label: v.group ? `${v.label} (${v.group})` : v.label }))
      return {
        type,
        label: s.label,
        width: s.defaultSize.width,
        height: s.defaultSize.height,
        ...(variants.length > 0 ? { variants } : {})
      }
    }),
    edge_types: Object.entries(pack.edges).map(([type, e]) => ({ type, label: e.label }))
  }
}

/** The state of the model in compact form. */
export function snapshot(doc: ModelDocument) {
  return {
    model_attrs: doc.attrs,
    nodes: doc.nodeOrder.flatMap((id) => {
      const n = doc.nodes[id]
      if (!n) return []
      const { name: _name, ...attrs } = n.attrs
      return [
        {
          id,
          type: n.type,
          label: nameOf(n.attrs),
          x: n.x,
          y: n.y,
          width: n.width,
          height: n.height,
          parent: n.parent,
          attached_to: n.attachedTo,
          ...(Object.keys(attrs).length > 0 ? { attrs } : {})
        }
      ]
    }),
    edges: doc.edgeOrder.flatMap((id) => {
      const e = doc.edges[id]
      return e ? [{ id, type: e.type, source: e.source, target: e.target, label: nameOf(e.attrs) }] : []
    })
  }
}

/** Attributes of a variant; null if it does not exist for this type. */
function variantAttrs(pack: LanguagePack, type: string, key: string): Attrs | null {
  return pack.variantsOf(type).find((v) => v.key === key)?.attrs ?? null
}

const rectIn =
  (doc: ModelDocument) =>
  (id: NodeId): Rect => {
    const n = doc.nodes[id]
    return n ? { x: n.x, y: n.y, width: n.width, height: n.height } : { x: 0, y: 0, width: 0, height: 0 }
  }

export interface AppliedOperations {
  command: Command | null
  /** Ids of newly created elements, by ref -- for later calls. */
  created: Record<string, string>
  /** Operations that could not be carried out -- in plain words. */
  warnings: string[]
}

/**
 * Translates the operations into commands.
 *
 * Each operation is tried right away on the intermediate state. Whatever
 * fails is skipped and reported instead of discarding the whole answer --
 * one wrong edge should not cost twenty correct elements.
 */
export function applyOperations(
  doc: ModelDocument,
  pack: LanguagePack,
  operations: readonly AiOperation[]
): AppliedOperations {
  const refs = new Map<string, string>()
  const resolve = (key: string | null) => (key === null ? null : (refs.get(key) ?? key))
  const commands: Command[] = []
  const warnings: string[] = []
  let current = doc

  operations.forEach((op, index) => {
    const stepLabel = `Step ${index + 1}`
    let command: Command | null = null

    switch (op.op) {
      case 'add_node': {
        const shape = op.type ? pack.shapes[op.type] : undefined
        if (!shape || !op.type) {
          warnings.push(`${stepLabel}: unknown element type “${op.type ?? ''}”`)
          return
        }
        // Place it like when placing by hand (Canvas.placeAt): whatever lands in a
        // pool belongs in it; a boundary event on an activity attaches.
        const { width, height } = shape.defaultSize
        const rectOf = rectIn(current)
        const mid = { x: (op.x ?? 0) + width / 2, y: (op.y ?? 0) + height / 2 }
        const hostId = attachHostAt(current, mid, op.type, { canAttach: pack.canAttach, rectOf })
        const position = hostId
          ? snapToBorder(rectOf(hostId), { width, height }, mid)
          : { x: op.x ?? 0, y: op.y ?? 0 }
        const variant = op.variant ? variantAttrs(pack, op.type, op.variant) : {}
        if (!variant) {
          warnings.push(`${stepLabel}: unknown variant “${op.variant ?? ''}” for ${op.type}`)
          return
        }
        const node = makeNode({
          type: op.type,
          ...position,
          width,
          height,
          parent: hostId
            ? current.nodes[hostId]!.parent
            : containerAt(current, mid, { isContainer: pack.isContainer, rectOf }),
          attachedTo: hostId,
          attrs: { ...(shape.defaultAttrs ?? {}), ...variant, name: op.label ?? pack.defaultName(op.type) }
        })
        if (op.ref) refs.set(op.ref, node.id)
        command = { kind: 'createNode', node, index: pack.isBackdrop(op.type) ? 0 : undefined }
        break
      }
      case 'add_edge': {
        const source = current.nodes[resolve(op.source) ?? '']
        const target = current.nodes[resolve(op.target) ?? '']
        if (!source || !target) {
          warnings.push(`${stepLabel}: connection to an element that does not exist`)
          return
        }
        if (op.type && !pack.edges[op.type]) {
          warnings.push(`${stepLabel}: unknown connection type “${op.type}”`)
          return
        }
        const type = op.type ?? pack.inferEdgeType(current, source, target)
        const verdict = pack.canConnect(current, source, target, type)
        if (!verdict.ok) {
          warnings.push(`${stepLabel}: ${verdict.reason ?? 'This connection is not allowed here'}`)
          return
        }
        const edge = makeEdge(type, source.id, target.id, [], op.label ? { name: op.label } : {})
        if (op.ref) refs.set(op.ref, edge.id)
        command = { kind: 'createEdge', edge }
        break
      }
      case 'update': {
        const id = resolve(op.id) ?? ''
        if (!current.nodes[id] && !current.edges[id]) {
          warnings.push(`${stepLabel}: element ${op.id ?? ''} not found`)
          return
        }
        const parts: Command[] = []
        if (op.label !== null) parts.push({ kind: 'setAttrs', id, attrs: { name: op.label } })
        if (op.type !== null) {
          const known = current.nodes[id] ? pack.shapes[op.type] : pack.edges[op.type]
          if (known) parts.push({ kind: 'setType', id, type: op.type })
          else warnings.push(`${stepLabel}: unknown type “${op.type}”`)
        }
        if (op.variant !== null) {
          const node = current.nodes[id]
          const attrs = node ? variantAttrs(pack, op.type ?? node.type, op.variant) : null
          if (attrs) parts.push({ kind: 'setAttrs', id, attrs })
          else warnings.push(`${stepLabel}: unknown variant “${op.variant}”`)
        }
        if (parts.length === 0) return
        command = { kind: 'batch', commands: parts }
        break
      }
      case 'delete': {
        const id = resolve(op.id) ?? ''
        if (!current.nodes[id] && !current.edges[id]) {
          warnings.push(`${stepLabel}: element ${op.id ?? ''} not found`)
          return
        }
        command = deleteElements(current, [id])
        break
      }
      case 'move': {
        const node = current.nodes[resolve(op.id) ?? '']
        if (!node || op.x === null || op.y === null) {
          warnings.push(`${stepLabel}: element ${op.id ?? ''} cannot be moved`)
          return
        }
        // Via the builder: children and boundary events come along.
        const movement = moveNodes(current, [node.id], op.x - node.x, op.y - node.y)
        if (node.attachedTo) {
          command = movement
          break
        }
        // Re-parent afterwards like when dragging by hand (Canvas, gesture 'move').
        const after = execute(current, movement).doc
        const parent = containerAt(
          after,
          { x: op.x + node.width / 2, y: op.y + node.height / 2 },
          { isContainer: pack.isContainer, rectOf: rectIn(after), exclude: new Set(expandDependents(current, [node.id])) }
        )
        command =
          parent === node.parent
            ? movement
            : { kind: 'batch', commands: [movement, { kind: 'setParent', id: node.id, parent }] }
        break
      }
      default:
        warnings.push(`${stepLabel}: unknown operation`)
        return
    }

    try {
      current = execute(current, command).doc
      commands.push(command)
    } catch (error) {
      if (!(error instanceof ModelError)) throw error
      warnings.push(`${stepLabel}: ${error.message}`)
    }
  })

  // Only report what really exists after all steps.
  const created = Object.fromEntries([...refs].filter(([, id]) => current.nodes[id] || current.edges[id]))
  return { command: commands.length > 0 ? { kind: 'batch', commands } : null, created, warnings }
}
