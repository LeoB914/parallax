import { BpmnModdle } from 'bpmn-moddle'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { type ModelDocument, type ModelEdge, type ModelNode, type NodeId, emptyDocument } from '../model/types'

/**
 * Exchange with other tools via BPMN 2.0 XML.
 *
 * The specification-faithful part -- the 500-page schema -- comes from
 * `bpmn-moddle`. Only the translation between our document model and the
 * specification's lives here.
 *
 * This is what makes the project interoperable at all: whoever exports here
 * can continue in Camunda, Signavio or a university tool -- and vice versa.
 */

const NS = 'http://parallax.local/bpmn'

interface Moddle {
  create: (type: string, attrs?: Record<string, unknown>) => ModdleElement
  toXML: (element: ModdleElement, options?: Record<string, unknown>) => Promise<{ xml: string }>
  fromXML: (xml: string) => Promise<{ rootElement: ModdleElement; warnings: unknown[] }>
}

interface ModdleElement {
  $type: string
  id?: string
  [key: string]: unknown
}

function moddle(): Moddle {
  return new (BpmnModdle as unknown as new () => Moddle)()
}

const EVENT_DEFINITION_TYPES: Record<string, string> = {
  message: 'bpmn:MessageEventDefinition',
  timer: 'bpmn:TimerEventDefinition',
  error: 'bpmn:ErrorEventDefinition',
  escalation: 'bpmn:EscalationEventDefinition',
  cancel: 'bpmn:CancelEventDefinition',
  compensate: 'bpmn:CompensateEventDefinition',
  conditional: 'bpmn:ConditionalEventDefinition',
  link: 'bpmn:LinkEventDefinition',
  signal: 'bpmn:SignalEventDefinition',
  terminate: 'bpmn:TerminateEventDefinition'
}

const DEFINITION_BY_TYPE = Object.fromEntries(
  Object.entries(EVENT_DEFINITION_TYPES).map(([k, v]) => [v, k])
)

const EDGE_TYPES = new Set(['bpmn:SequenceFlow', 'bpmn:MessageFlow', 'bpmn:Association', 'bpmn:DataAssociation'])
const ARTIFACT_TYPES = new Set(['bpmn:Group', 'bpmn:TextAnnotation'])

// ---------------------------------------------------------------- Export ---

export interface BpmnExport {
  xml: string
  /** What could not be translated without loss. */
  warnings: string[]
}

function strAttr(node: { attrs: Record<string, unknown> }, key: string): string | undefined {
  const v = node.attrs[key]
  return typeof v === 'string' && v !== '' ? v : undefined
}

export async function documentToBpmnXml(doc: ModelDocument, title: string): Promise<BpmnExport> {
  const m = moddle()
  const warnings: string[] = []
  const elements = new Map<NodeId, ModdleElement>()

  const pools = doc.nodeOrder.filter((id) => doc.nodes[id]!.type === 'bpmn:Participant')
  const lanes = doc.nodeOrder.filter((id) => doc.nodes[id]!.type === 'bpmn:Lane')

  /** The pool an element lies in -- determines its process. */
  const poolOf = (id: NodeId): NodeId | null => {
    let cursor: NodeId | null = id
    const seen = new Set<NodeId>()
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor)
      const current: ModelNode | undefined = doc.nodes[cursor]
      if (!current) return null
      if (current.type === 'bpmn:Participant') return current.id
      cursor = current.parent
    }
    return null
  }

  // --- Translate nodes ---
  const buildNode = (node: ModelNode): ModdleElement | null => {
    if (node.type === 'bpmn:Participant' || node.type === 'bpmn:Lane') return null

    const attrs: Record<string, unknown> = { id: node.id }
    const name = strAttr(node, 'name')
    if (name) attrs['name'] = name

    // Events: definition, interruption, attachment
    if (node.type.endsWith('Event')) {
      const definition = strAttr(node, 'eventDefinition') ?? 'none'
      const typeName = EVENT_DEFINITION_TYPES[definition]
      if (typeName) {
        attrs['eventDefinitions'] = [m.create(typeName, {})]
      } else if (definition === 'multiple' || definition === 'parallelMultiple') {
        // According to the specification, multiple events consist of several
        // definitions. Which ones is not (yet) recorded by our model.
        warnings.push(
          `“${name ?? node.id}”: multiple events need several event definitions — this is lost on export.`
        )
        if (definition === 'parallelMultiple') attrs['parallelMultiple'] = true
      }
      if (node.type === 'bpmn:BoundaryEvent') {
        attrs['cancelActivity'] = node.attrs['isInterrupting'] !== false
        if (node.attachedTo) attrs['attachedToRef'] = { id: node.attachedTo }
      }
      if (node.type === 'bpmn:StartEvent' && node.attrs['isInterrupting'] === false) {
        attrs['isInterrupting'] = false
      }
    }

    // Activities: loop, compensation, event subprocess
    switch (node.attrs['loop']) {
      case 'standard':
        attrs['loopCharacteristics'] = m.create('bpmn:StandardLoopCharacteristics', {})
        break
      case 'parallel':
        attrs['loopCharacteristics'] = m.create('bpmn:MultiInstanceLoopCharacteristics', { isSequential: false })
        break
      case 'sequential':
        attrs['loopCharacteristics'] = m.create('bpmn:MultiInstanceLoopCharacteristics', { isSequential: true })
        break
    }
    if (node.attrs['isForCompensation'] === true) attrs['isForCompensation'] = true
    if (node.type === 'bpmn:SubProcess' && node.attrs['triggeredByEvent'] === true) {
      attrs['triggeredByEvent'] = true
    }
    if (node.type === 'bpmn:EventBasedGateway') {
      attrs['instantiate'] = node.attrs['instantiate'] === true
      attrs['eventGatewayType'] = node.attrs['eventGatewayType'] === 'parallel' ? 'Parallel' : 'Exclusive'
    }
    if (node.type === 'bpmn:TextAnnotation' && name) {
      attrs['text'] = name
      delete attrs['name']
    }

    // Data objects: the reference is drawn, the object stands behind it.
    if (node.type === 'bpmn:DataObjectReference') {
      const dataObject = m.create('bpmn:DataObject', {
        id: `${node.id}_obj`,
        isCollection: node.attrs['isCollection'] === true
      })
      attrs['dataObjectRef'] = dataObject
    }

    return m.create(node.type, attrs)
  }

  for (const id of doc.nodeOrder) {
    const built = buildNode(doc.nodes[id]!)
    if (built) elements.set(id, built)
  }

  // Redirect attachments to the real objects afterwards
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    const built = elements.get(id)
    if (built && node.attachedTo && elements.has(node.attachedTo)) {
      built['attachedToRef'] = elements.get(node.attachedTo)
    }
  }

  // --- Nesting: subprocesses get their children ---
  const childrenOf = new Map<NodeId | null, NodeId[]>()
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    // Lanes are not containment in the specification's sense -- they only
    // reference. Their content belongs to the pool's process.
    let owner: NodeId | null = node.parent
    while (owner && doc.nodes[owner]?.type === 'bpmn:Lane') owner = doc.nodes[owner]!.parent
    const list = childrenOf.get(owner) ?? []
    list.push(id)
    childrenOf.set(owner, list)
  }

  const flowElementsOf = (owner: NodeId | null): ModdleElement[] => {
    const result: ModdleElement[] = []
    for (const id of childrenOf.get(owner) ?? []) {
      const built = elements.get(id)
      if (!built) continue
      if (ARTIFACT_TYPES.has(doc.nodes[id]!.type)) continue
      const children = flowElementsOf(id)
      if (children.length > 0) built['flowElements'] = children
      result.push(built)
    }
    return result
  }

  const artifactsOf = (owner: NodeId | null): ModdleElement[] =>
    (childrenOf.get(owner) ?? [])
      .filter((id) => ARTIFACT_TYPES.has(doc.nodes[id]!.type))
      .map((id) => elements.get(id))
      .filter((e): e is ModdleElement => Boolean(e))

  // --- Edges ---
  const edgeElements = new Map<string, ModdleElement>()
  const messageFlows: ModdleElement[] = []
  for (const id of doc.edgeOrder) {
    const edge = doc.edges[id]!
    const source = elements.get(edge.source)
    const target = elements.get(edge.target)
    const attrs: Record<string, unknown> = { id: edge.id }
    const name = strAttr(edge, 'name')
    if (name) attrs['name'] = name
    if (source) attrs['sourceRef'] = source
    if (target) attrs['targetRef'] = target

    if (edge.type === 'bpmn:SequenceFlow' && edge.attrs['conditionType'] === 'conditional') {
      attrs['conditionExpression'] = m.create('bpmn:FormalExpression', { body: '' })
    }

    const type = edge.type === 'bpmn:DataAssociation' ? 'bpmn:Association' : edge.type
    const built = m.create(type, attrs)
    edgeElements.set(id, built)
    if (type === 'bpmn:MessageFlow') messageFlows.push(built)
  }

  const flowEdgesOf = (owner: NodeId | null): ModdleElement[] =>
    doc.edgeOrder
      .filter((id) => {
        const edge = doc.edges[id]!
        if (edge.type === 'bpmn:MessageFlow') return false
        if (edge.type === 'bpmn:Association' || edge.type === 'bpmn:DataAssociation') return false
        const p = poolOf(edge.source)
        return (owner === null && p === null) || p === owner
      })
      .map((id) => edgeElements.get(id))
      .filter((e): e is ModdleElement => Boolean(e))

  const associationsOf = (owner: NodeId | null): ModdleElement[] =>
    doc.edgeOrder
      .filter((id) => {
        const edge = doc.edges[id]!
        if (edge.type !== 'bpmn:Association' && edge.type !== 'bpmn:DataAssociation') return false
        const p = poolOf(edge.source)
        return (owner === null && p === null) || p === owner
      })
      .map((id) => edgeElements.get(id))
      .filter((e): e is ModdleElement => Boolean(e))

  // --- Processes and collaboration ---
  const processes: ModdleElement[] = []
  const participants: ModdleElement[] = []

  const buildProcess = (owner: NodeId | null, index: number): ModdleElement => {
    const attrs: Record<string, unknown> = {
      id: owner ? `${owner}_process` : `Process_${index}`,
      isExecutable: false
    }
    const custom = [...flowElementsOf(owner), ...flowEdgesOf(owner)]
    if (custom.length > 0) attrs['flowElements'] = custom
    const artifacts = [...artifactsOf(owner), ...associationsOf(owner)]
    if (artifacts.length > 0) attrs['artifacts'] = artifacts

    // Lanes reference their elements instead of containing them.
    const ownLanes = lanes.filter((id) => poolOf(id) === owner)
    if (ownLanes.length > 0) {
      attrs['laneSets'] = [
        m.create('bpmn:LaneSet', {
          id: `${attrs['id'] as string}_lanes`,
          lanes: ownLanes.map((laneId) =>
            m.create('bpmn:Lane', {
              id: laneId,
              name: strAttr(doc.nodes[laneId]!, 'name'),
              flowNodeRef: doc.nodeOrder
                .filter((n) => doc.nodes[n]!.parent === laneId && elements.has(n))
                .map((n) => elements.get(n)!)
            })
          )
        })
      ]
    }

    return m.create('bpmn:Process', attrs)
  }

  let rootElement: ModdleElement
  if (pools.length > 0) {
    pools.forEach((poolId, i) => {
      const process = buildProcess(poolId, i + 1)
      processes.push(process)
      participants.push(
        m.create('bpmn:Participant', {
          id: poolId,
          name: strAttr(doc.nodes[poolId]!, 'name'),
          processRef: process
        })
      )
    })
    // Elements outside any pool get a process of their own.
    if ((childrenOf.get(null) ?? []).some((id) => elements.has(id))) {
      processes.push(buildProcess(null, processes.length + 1))
    }
    rootElement = m.create('bpmn:Collaboration', {
      id: 'Collaboration_1',
      participants,
      messageFlows
    })
  } else {
    const process = buildProcess(null, 1)
    processes.push(process)
    rootElement = process
  }

  // --- Diagram data: without it the file would only be a data model ---
  const planeElements: ModdleElement[] = []
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    const target = elements.get(id) ?? (node.type === 'bpmn:Participant' ? participants.find((p) => p.id === id) : undefined)
    if (!target) continue
    const shapeAttrs: Record<string, unknown> = {
      id: `${id}_di`,
      bpmnElement: target,
      bounds: m.create('dc:Bounds', { x: node.x, y: node.y, width: node.width, height: node.height })
    }
    if (node.type === 'bpmn:Participant' || node.type === 'bpmn:Lane') shapeAttrs['isHorizontal'] = true
    if (node.attrs['isExpanded'] === true) shapeAttrs['isExpanded'] = true
    planeElements.push(m.create('bpmndi:BPMNShape', shapeAttrs))
  }
  for (const id of doc.edgeOrder) {
    const built = edgeElements.get(id)
    if (!built) continue
    const edge = doc.edges[id]!
    const source = doc.nodes[edge.source]
    const target = doc.nodes[edge.target]
    if (!source || !target) continue
    const points =
      edge.waypoints.length > 0
        ? edge.waypoints
        : [
            { x: source.x + source.width / 2, y: source.y + source.height / 2 },
            { x: target.x + target.width / 2, y: target.y + target.height / 2 }
          ]
    planeElements.push(
      m.create('bpmndi:BPMNEdge', {
        id: `${id}_di`,
        bpmnElement: built,
        waypoint: points.map((p) => m.create('dc:Point', { x: p.x, y: p.y }))
      })
    )
  }

  const definitions = m.create('bpmn:Definitions', {
    id: 'Definitions_1',
    name: title,
    targetNamespace: NS,
    exporter: 'Parallax',
    rootElements: pools.length > 0 ? [rootElement, ...processes] : processes,
    diagrams: [
      m.create('bpmndi:BPMNDiagram', {
        id: 'Diagram_1',
        plane: m.create('bpmndi:BPMNPlane', {
          id: 'Plane_1',
          bpmnElement: rootElement,
          planeElement: planeElements
        })
      })
    ]
  })

  const { xml } = await m.toXML(definitions, { format: true })
  return { xml, warnings }
}

// ---------------------------------------------------------------- Import ---

export interface BpmnImport {
  document: ModelDocument
  title: string
  warnings: string[]
}

const DEFAULT_SIZES: Record<string, { width: number; height: number }> = {
  event: { width: 36, height: 36 },
  gateway: { width: 50, height: 50 },
  activity: { width: 100, height: 80 }
}

/**
 * Reads a BPMN 2.0 file.
 *
 * The rendering is based on the file's diagram data. If it is missing --
 * which happens with purely machine-generated files -- the elements get
 * fallback positions and the user is told.
 */
export async function bpmnXmlToDocument(xml: string): Promise<BpmnImport> {
  const m = moddle()
  const warnings: string[] = []
  const { rootElement } = await m.fromXML(xml)

  if (rootElement.$type !== 'bpmn:Definitions') {
    throw new Error('The file contains no BPMN 2.0 definitions')
  }

  // Collect all shapes and edges from the diagram data.
  const bounds = new Map<string, { x: number; y: number; width: number; height: number }>()
  const waypoints = new Map<string, { x: number; y: number }[]>()
  for (const diagram of (rootElement['diagrams'] as ModdleElement[] | undefined) ?? []) {
    const plane = diagram['plane'] as ModdleElement | undefined
    for (const el of ((plane?.['planeElement'] as ModdleElement[] | undefined) ?? [])) {
      const ref = (el['bpmnElement'] as ModdleElement | undefined)?.id
      if (!ref) continue
      if (el.$type === 'bpmndi:BPMNShape') {
        const b = el['bounds'] as ModdleElement | undefined
        if (b) {
          bounds.set(ref, {
            x: Number(b['x']) || 0,
            y: Number(b['y']) || 0,
            width: Number(b['width']) || 100,
            height: Number(b['height']) || 80
          })
        }
      } else if (el.$type === 'bpmndi:BPMNEdge') {
        const points = ((el['waypoint'] as ModdleElement[] | undefined) ?? []).map((p) => ({
          x: Number(p['x']) || 0,
          y: Number(p['y']) || 0
        }))
        if (points.length > 0) waypoints.set(ref, points)
      }
    }
  }

  let doc = emptyDocument('bpmn')
  const idMap = new Map<string, NodeId>()
  let fallback = 0

  const sizeFor = (type: string) => {
    if (type.endsWith('Event')) return DEFAULT_SIZES['event']!
    if (type.endsWith('Gateway')) return DEFAULT_SIZES['gateway']!
    if (type === 'bpmn:Participant') return { width: 600, height: 200 }
    if (type === 'bpmn:Lane') return { width: 570, height: 100 }
    return DEFAULT_SIZES['activity']!
  }

  const addNode = (el: ModdleElement, parent: NodeId | null): NodeId | null => {
    const id = el.id
    if (!id) return null
    const b = bounds.get(id)
    if (!b) {
      fallback += 1
      warnings.push(`“${(el['name'] as string) ?? id}” has no diagram data — a fallback position was used.`)
    }
    const size = b ?? { ...sizeFor(el.$type), x: (fallback % 8) * 160, y: Math.floor(fallback / 8) * 120 }

    const attrs: Record<string, unknown> = {}
    if (typeof el['name'] === 'string' && el['name'] !== '') attrs['name'] = el['name']
    if (el.$type === 'bpmn:TextAnnotation' && typeof el['text'] === 'string') attrs['name'] = el['text']

    const defs = (el['eventDefinitions'] as ModdleElement[] | undefined) ?? []
    if (defs.length === 1) {
      const name = DEFINITION_BY_TYPE[defs[0]!.$type]
      if (name) attrs['eventDefinition'] = name
    } else if (defs.length > 1) {
      attrs['eventDefinition'] = el['parallelMultiple'] === true ? 'parallelMultiple' : 'multiple'
    } else {
      attrs['eventDefinition'] = 'none'
    }

    if (el.$type === 'bpmn:BoundaryEvent') attrs['isInterrupting'] = el['cancelActivity'] !== false
    if (el.$type === 'bpmn:StartEvent' && el['isInterrupting'] === false) attrs['isInterrupting'] = false
    if (el['triggeredByEvent'] === true) attrs['triggeredByEvent'] = true
    if (el['isForCompensation'] === true) attrs['isForCompensation'] = true
    if (el['instantiate'] === true) attrs['instantiate'] = true
    if (el['eventGatewayType'] === 'Parallel') attrs['eventGatewayType'] = 'parallel'

    const loop = el['loopCharacteristics'] as ModdleElement | undefined
    if (loop?.$type === 'bpmn:StandardLoopCharacteristics') attrs['loop'] = 'standard'
    else if (loop?.$type === 'bpmn:MultiInstanceLoopCharacteristics') {
      attrs['loop'] = loop['isSequential'] === true ? 'sequential' : 'parallel'
    }

    const node: ModelNode = {
      ...makeNode({
        type: el.$type,
        x: size.x ?? 0,
        y: size.y ?? 0,
        width: size.width,
        height: size.height,
        parent,
        attrs
      })
    }
    doc = execute(doc, { kind: 'createNode', node }).doc
    idMap.set(id, node.id)
    return node.id
  }

  const walkFlowElements = (container: ModdleElement, parent: NodeId | null): void => {
    for (const el of ((container['flowElements'] as ModdleElement[] | undefined) ?? [])) {
      if (EDGE_TYPES.has(el.$type)) continue
      const created = addNode(el, parent)
      if (created) walkFlowElements(el, created)
    }
    for (const el of ((container['artifacts'] as ModdleElement[] | undefined) ?? [])) {
      if (el.$type === 'bpmn:Association') continue
      addNode(el, parent)
    }
  }

  const roots = (rootElement['rootElements'] as ModdleElement[] | undefined) ?? []
  const processes = new Map<string, ModdleElement>()
  for (const el of roots) if (el.$type === 'bpmn:Process' && el.id) processes.set(el.id, el)

  const collaboration = roots.find((el) => el.$type === 'bpmn:Collaboration')
  if (collaboration) {
    for (const participant of ((collaboration['participants'] as ModdleElement[] | undefined) ?? [])) {
      const poolId = addNode(participant, null)
      const process = participant['processRef'] as ModdleElement | undefined
      if (process && poolId) walkFlowElements(process, poolId)
    }
  } else {
    for (const process of processes.values()) walkFlowElements(process, null)
  }

  // --- Attachments and edges, once all nodes are in place ---
  const allElements: ModdleElement[] = []
  const collect = (container: ModdleElement) => {
    for (const el of ((container['flowElements'] as ModdleElement[] | undefined) ?? [])) {
      allElements.push(el)
      collect(el)
    }
    for (const el of ((container['artifacts'] as ModdleElement[] | undefined) ?? [])) allElements.push(el)
  }
  for (const process of processes.values()) collect(process)
  if (collaboration) {
    for (const msgFlow of ((collaboration['messageFlows'] as ModdleElement[] | undefined) ?? [])) {
      allElements.push(msgFlow)
    }
  }

  for (const el of allElements) {
    if (el.$type !== 'bpmn:BoundaryEvent') continue
    const custom = el.id ? idMap.get(el.id) : undefined
    const host = (el['attachedToRef'] as ModdleElement | undefined)?.id
    const hostId = host ? idMap.get(host) : undefined
    if (custom && hostId) doc = execute(doc, { kind: 'setAttachment', id: custom, attachedTo: hostId }).doc
  }

  for (const el of allElements) {
    if (!EDGE_TYPES.has(el.$type)) continue
    const source = (el['sourceRef'] as ModdleElement | undefined)?.id
    const target = (el['targetRef'] as ModdleElement | undefined)?.id
    const s = source ? idMap.get(source) : undefined
    const t = target ? idMap.get(target) : undefined
    if (!s || !t) {
      warnings.push(`The connection “${el.id ?? '?'}” refers to an element that was not imported.`)
      continue
    }
    const attrs: Record<string, unknown> = {}
    if (typeof el['name'] === 'string' && el['name'] !== '') attrs['name'] = el['name']
    if (el['conditionExpression']) attrs['conditionType'] = 'conditional'
    const edge: ModelEdge = makeEdge(el.$type, s, t, (el.id && waypoints.get(el.id)) || [], attrs)
    doc = execute(doc, { kind: 'createEdge', edge }).doc
  }

  const title = typeof rootElement['name'] === 'string' && rootElement['name'] !== ''
    ? (rootElement['name'] as string)
    : 'Imported model'

  return { document: doc, title, warnings }
}
