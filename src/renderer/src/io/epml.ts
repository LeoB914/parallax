import { Parser } from 'saxen'
import {
  AND,
  APP,
  CONTROL_FLOW,
  EVENT,
  FUNCTION,
  INFO,
  LINKED_PROCESS,
  OR,
  ORG_UNIT,
  PATH,
  XOR,
  inferEdgeType,
  linkedProcessOf
} from '../language/epc/rules'
import { SHAPES } from '../language/epc/shapes'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { type ModelDocument, type NodeId, emptyDocument } from '../model/types'
import { escape } from './pnml'

/**
 * EPML -- the EPC Markup Language (Mendling/Nüttgens), the interchange format
 * for event-driven process chains.
 *
 * Control flow goes into `arc` elements, organisational units, information
 * objects and application systems into EPML's `participant`, `dataField` and
 * `application`, their links into `relation`. Positions are the bounding box
 * from the top left corner, exactly like our model.
 *
 * A linked process lives in another file here, while EPML's `toProcess`
 * points to an epcId in the same file -- so the link is written as an
 * attribute with a declared type instead.
 */

const NS = 'http://www.epml.de'

const TAG_OF: Record<string, string> = {
  [EVENT]: 'event',
  [FUNCTION]: 'function',
  [PATH]: 'processInterface',
  [AND]: 'and',
  [OR]: 'or',
  [XOR]: 'xor',
  [ORG_UNIT]: 'participant',
  [INFO]: 'dataField',
  [APP]: 'application'
}
const TYPE_OF: Record<string, string> = Object.fromEntries(Object.entries(TAG_OF).map(([type, tag]) => [tag, type]))
const CONNECTOR_TAGS = new Set(['and', 'or', 'xor'])

export interface EpmlExport {
  xml: string
  warnings: string[]
}

export function documentToEpml(doc: ModelDocument, title: string): EpmlExport {
  const warnings: string[] = []
  // EPML ids are numbers, unique in the whole file.
  const ids = new Map<string, number>()
  const idOf = (id: string) => {
    if (!ids.has(id)) ids.set(id, ids.size + 1)
    return ids.get(id)!
  }

  const elements: string[] = []
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    const tag = TAG_OF[node.type]
    if (!tag) {
      warnings.push(`Element ${id} has a type EPML does not know and was skipped.`)
      continue
    }
    const name = typeof node.attrs['name'] === 'string' ? node.attrs['name'] : ''
    const nameBlock = CONNECTOR_TAGS.has(tag) && name === '' ? '' : `\n        <name>${escape(name)}</name>`
    const position = `\n        <graphics><position x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}"/></graphics>`
    const link = linkedProcessOf(node)
    const attribute = link ? `\n        <attribute typeRef="${LINKED_PROCESS}" value="${escape(link)}"/>` : ''
    elements.push(`      <${tag} id="${idOf(id)}">${nameBlock}${position}${attribute}\n      </${tag}>`)
  }

  for (const id of doc.edgeOrder) {
    const edge = doc.edges[id]!
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue
    const from = idOf(edge.source)
    const to = idOf(edge.target)
    if (edge.type === CONTROL_FLOW) {
      elements.push(`      <arc id="${idOf(id)}">\n        <flow source="${from}" target="${to}"/>\n      </arc>`)
    } else {
      elements.push(`      <relation from="${from}" to="${to}"/>`)
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<epml:epml xmlns:epml="${NS}">
  <coordinates xOrigin="leftToRight" yOrigin="topToBottom"/>
  <attributeTypes>
    <attributeType typeId="${LINKED_PROCESS}">
      <description>Name of the process a function is detailed in or a process interface leads to</description>
    </attributeType>
  </attributeTypes>
  <directory name="Root">
    <epc epcId="1" name="${escape(title)}">
${elements.join('\n')}
    </epc>
  </directory>
</epml:epml>
`
  return { xml, warnings }
}

// ---------------------------------------------------------------- Import ---

interface RawNode {
  id: string
  type: string
  name: string
  defRef?: string
  link?: string
  linkEpcId?: string
  box?: { x: number; y: number; width?: number; height?: number }
}

export interface EpmlImport {
  document: ModelDocument
  title: string
  warnings: string[]
}

export function epmlToDocument(xml: string): EpmlImport {
  const warnings: string[] = []
  const nodes: RawNode[] = []
  const arcs: { source: string; target: string }[] = []
  const relations: { from: string; to: string }[] = []
  const definitions = new Map<string, string>()
  const epcNames = new Map<string, string>()
  let flipX = false
  let flipY = false

  const stack: string[] = []
  let epcCount = 0
  let inFirstEpc = false
  let current: RawNode | null = null
  let definition: string | null = null
  let text = ''

  const parser = new Parser()

  parser.on('openTag', (tagName: string, getAttrs: () => Record<string, string>) => {
    const tag = tagName.includes(':') ? tagName.slice(tagName.indexOf(':') + 1) : tagName
    stack.push(tag)
    const attrs = getAttrs()
    text = ''

    if (tag === 'coordinates') {
      flipX = attrs['xOrigin'] === 'rightToLeft'
      flipY = attrs['yOrigin'] === 'bottomToTop'
    } else if (tag === 'definition') {
      definition = attrs['defId'] ?? null
    } else if (tag === 'epc') {
      epcCount += 1
      if (attrs['epcId']) epcNames.set(attrs['epcId'], attrs['name'] ?? '')
      inFirstEpc = epcCount === 1
    } else if (!inFirstEpc) {
      return
    } else if (TYPE_OF[tag] && stack.at(-2) === 'epc') {
      const id = attrs['id']
      if (!id) {
        warnings.push(`A <${tag}> without an id was skipped.`)
        return
      }
      current = { id, type: TYPE_OF[tag]!, name: '', defRef: attrs['defRef'] }
      nodes.push(current)
    } else if (tag === 'position' && current && !current.box) {
      // Only the first position counts; arcs have their own, which are skipped.
      current.box = {
        x: Number(attrs['x']),
        y: Number(attrs['y']),
        width: attrs['width'] ? Number(attrs['width']) : undefined,
        height: attrs['height'] ? Number(attrs['height']) : undefined
      }
    } else if (tag === 'toProcess' && current) {
      current.linkEpcId = attrs['linkToEpcId']
    } else if (tag === 'attribute' && current && attrs['typeRef'] === LINKED_PROCESS) {
      current.link = attrs['value']
    } else if (tag === 'flow' && stack.at(-2) === 'arc') {
      if (attrs['source'] && attrs['target']) arcs.push({ source: attrs['source'], target: attrs['target'] })
      else warnings.push('An <arc> without source or target was skipped.')
    } else if (tag === 'relation' && stack.at(-2) === 'epc') {
      if (attrs['from'] && attrs['to']) relations.push({ from: attrs['from'], to: attrs['to'] })
    }
  })

  parser.on('text', (value: string, decode: (t: string) => string) => {
    if (stack.at(-1) === 'name') text += decode(value)
  })

  parser.on('closeTag', (tagName: string) => {
    const tag = tagName.includes(':') ? tagName.slice(tagName.indexOf(':') + 1) : tagName
    stack.pop()
    if (tag === 'name') {
      const name = text.replace(/\s+/g, ' ').trim()
      if (definition !== null && stack.at(-1) === 'definition') definitions.set(definition, name)
      else if (current && stack.at(-1) === TAG_OF[current.type]) current.name = name
    } else if (tag === 'definition') {
      definition = null
    } else if (tag === 'epc') {
      inFirstEpc = false
    } else if (current && tag === TAG_OF[current.type] && stack.at(-1) === 'epc') {
      current = null
    }
  })

  parser.on('error', (error: unknown) => {
    throw new Error(`The EPML file is malformed: ${String(error)}`)
  })

  parser.parse(xml)

  if (epcCount === 0) throw new Error('The file contains no EPC')
  if (epcCount > 1) {
    warnings.push(`The file contains ${epcCount} processes — only the first, “${[...epcNames.values()][0] || '1'}”, was imported.`)
  }

  let doc = emptyDocument('epc')
  const idMap = new Map<string, NodeId>()
  let fallback = 0

  for (const raw of nodes) {
    const size = SHAPES[raw.type]!.defaultSize
    const width = raw.box?.width && raw.box.width > 0 ? raw.box.width : size.width
    const height = raw.box?.height && raw.box.height > 0 ? raw.box.height : size.height
    let x: number
    let y: number
    if (raw.box && Number.isFinite(raw.box.x) && Number.isFinite(raw.box.y)) {
      x = flipX ? -raw.box.x - width : raw.box.x
      y = flipY ? -raw.box.y - height : raw.box.y
    } else {
      x = (fallback % 4) * 200
      y = Math.floor(fallback / 4) * 120
      fallback += 1
    }

    const name = raw.name || (raw.defRef ? definitions.get(raw.defRef) : '') || ''
    const link = raw.link ?? (raw.linkEpcId ? epcNames.get(raw.linkEpcId) || `EPC ${raw.linkEpcId}` : undefined)
    const attrs: Record<string, unknown> = {}
    if (name) attrs['name'] = name
    if (link && (raw.type === FUNCTION || raw.type === PATH)) attrs[LINKED_PROCESS] = link

    const node = makeNode({ type: raw.type, x, y, width, height, attrs })
    doc = execute(doc, { kind: 'createNode', node }).doc
    idMap.set(raw.id, node.id)
  }
  if (fallback > 0) warnings.push(`${fallback} elements had no position and were laid out in a grid.`)

  for (const arc of arcs) {
    const source = idMap.get(arc.source)
    const target = idMap.get(arc.target)
    if (!source || !target) {
      warnings.push(`An arc refers to an element that was not imported (${arc.source} → ${arc.target}).`)
      continue
    }
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge(CONTROL_FLOW, source, target) }).doc
  }

  for (const relation of relations) {
    const source = idMap.get(relation.from)
    const target = idMap.get(relation.to)
    const type = source && target ? inferEdgeType(doc, doc.nodes[source]!, doc.nodes[target]!) : CONTROL_FLOW
    // A relation that is no assignment (e.g. between two participants) has no place here.
    if (!source || !target || type === CONTROL_FLOW) {
      warnings.push(`A relation (${relation.from} → ${relation.to}) could not be imported.`)
      continue
    }
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge(type, source, target) }).doc
  }

  return { document: doc, title: [...epcNames.values()][0] || 'Imported process chain', warnings }
}
