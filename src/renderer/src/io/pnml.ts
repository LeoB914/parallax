import { Parser } from 'saxen'
import { PLACE, TRANSITION, capacityOf, isInhibitor, isPlace, tokensOf, weightOf } from '../language/petri/rules'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { type ModelDocument, type ModelNode, type NodeId, emptyDocument } from '../model/types'

/**
 * PNML -- the interchange format for Petri nets (ISO/IEC 15909-2).
 *
 * Why it is here: a Petri net from this tool should be processable in an
 * analysis tool such as LoLA, TAPAAL or CPN Tools -- reachability,
 * boundedness and deadlock freedom are questions answered there. Without
 * this format the model would be locked in here.
 *
 * The P/T net core of the standard is implemented. PNML knows inhibitor
 * arcs only through extensions; they are reported explicitly on export.
 */

const NS = 'http://www.pnml.org/version-2009/grammar/pnml'
const PT_NET = 'http://www.pnml.org/version-2009/grammar/ptnet'

export interface PnmlExport {
  xml: string
  warnings: string[]
}

export function escape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function nameBlock(node: { attrs: Record<string, unknown> }, indent: string): string {
  const name = node.attrs['name']
  if (typeof name !== 'string' || name === '') return ''
  return `\n${indent}<name><text>${escape(name)}</text></name>`
}

export function documentToPnml(doc: ModelDocument, title: string): PnmlExport {
  const warnings: string[] = []
  const parts: string[] = []

  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id]!
    // PNML positions elements by their centre, not their top left corner.
    const cx = node.x + node.width / 2
    const cy = node.y + node.height / 2
    const position = `\n        <graphics><position x="${cx}" y="${cy}"/></graphics>`

    if (isPlace(node.type)) {
      const tokens = tokensOf(node)
      const marking = tokens > 0 ? `\n        <initialMarking><text>${tokens}</text></initialMarking>` : ''
      if (capacityOf(node) !== Infinity) {
        warnings.push(
          `“${(node.attrs['name'] as string) || id}”: PNML has no place capacity — the limit is lost.`
        )
      }
      parts.push(`      <place id="${escape(id)}">${nameBlock(node, '        ')}${position}${marking}\n      </place>`)
    } else if (node.type === TRANSITION) {
      parts.push(`      <transition id="${escape(id)}">${nameBlock(node, '        ')}${position}\n      </transition>`)
    }
  }

  for (const id of doc.edgeOrder) {
    const edge = doc.edges[id]!
    if (!doc.nodes[edge.source] || !doc.nodes[edge.target]) continue
    const weight = weightOf(edge)
    const caption = weight > 1 ? `\n        <inscription><text>${weight}</text></inscription>` : ''
    if (isInhibitor(edge)) {
      warnings.push(
        `Arc ${id}: inhibitor arcs are not part of core PNML — it is written as an ordinary arc.`
      )
    }
    parts.push(
      `      <arc id="${escape(id)}" source="${escape(edge.source)}" target="${escape(edge.target)}">${caption}\n      </arc>`
    )
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<pnml xmlns="${NS}">
  <net id="net1" type="${PT_NET}">
    <name><text>${escape(title)}</text></name>
    <page id="page1">
${parts.join('\n')}
    </page>
  </net>
</pnml>
`
  return { xml, warnings }
}

// ---------------------------------------------------------------- Import ---

interface RawNode {
  id: string
  kind: 'place' | 'transition'
  name?: string
  tokens?: number
  x?: number
  y?: number
}

interface RawEdge {
  id: string
  source: string
  target: string
  weight?: number
}

export interface PnmlImport {
  document: ModelDocument
  title: string
  warnings: string[]
}

const PLACE_SIZE = 48
const TRANSITION_SIZE = 48

export function pnmlToDocument(xml: string): PnmlImport {
  const warnings: string[] = []
  const node: RawNode[] = []
  const edges: RawEdge[] = []
  let netName = ''

  // Where are we right now? PNML nests <text> deeply, and the same element
  // name means different things depending on its surroundings.
  const filePath: string[] = []
  let currentNode: RawNode | null = null
  let currentEdge: RawEdge | null = null

  const parser = new Parser()

  parser.on('openTag', (name: string, attrGetter: () => Record<string, string>) => {
    const abbrev = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
    filePath.push(abbrev)
    const attrs = attrGetter()

    switch (abbrev) {
      case 'place':
      case 'transition': {
        const id = attrs['id']
        if (!id) {
          warnings.push(`A <${abbrev}> without an id was skipped.`)
          return
        }
        currentNode = { id, kind: abbrev }
        node.push(currentNode)
        break
      }
      case 'arc': {
        const id = attrs['id']
        const source = attrs['source']
        const target = attrs['target']
        if (!id || !source || !target) {
          warnings.push('An <arc> without id, source or target was skipped.')
          return
        }
        currentEdge = { id, source, target }
        edges.push(currentEdge)
        break
      }
      case 'position': {
        if (currentNode) {
          currentNode.x = Number(attrs['x'])
          currentNode.y = Number(attrs['y'])
        }
        break
      }
    }
  })

  parser.on('closeTag', (name: string) => {
    const abbrev = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
    filePath.pop()
    if (abbrev === 'place' || abbrev === 'transition') currentNode = null
    if (abbrev === 'arc') currentEdge = null
  })

  parser.on('text', (value: string, decode: (t: string) => string) => {
    if (filePath.at(-1) !== 'text') return
    const text = decode(value).trim()
    if (text === '') return
    const env = filePath.at(-2)

    if (env === 'name') {
      if (currentNode) currentNode.name = text
      // The net name sits outside any node.
      else if (!currentEdge && netName === '') netName = text
    } else if (env === 'initialMarking' && currentNode) {
      const num = Number.parseInt(text, 10)
      if (Number.isFinite(num) && num >= 0) currentNode.tokens = num
    } else if (env === 'inscription' && currentEdge) {
      const num = Number.parseInt(text, 10)
      if (Number.isFinite(num) && num >= 1) currentEdge.weight = num
    }
  })

  parser.on('error', (error: unknown) => {
    throw new Error(`The PNML file is malformed: ${String(error)}`)
  })

  parser.parse(xml)

  if (node.length === 0 && edges.length === 0) {
    throw new Error('The file contains no Petri net')
  }

  // --- Convert into our document model ---
  let doc = emptyDocument('petri')
  const idMap = new Map<string, NodeId>()
  let fallback = 0

  for (const raw of node) {
    const size = raw.kind === 'place' ? PLACE_SIZE : TRANSITION_SIZE
    const hasPosition = Number.isFinite(raw.x) && Number.isFinite(raw.y)
    if (!hasPosition) {
      warnings.push(`“${raw.name ?? raw.id}” has no position — a fallback position was used.`)
    }
    const cx = hasPosition ? (raw.x as number) : (fallback % 6) * 140
    const cy = hasPosition ? (raw.y as number) : Math.floor(fallback / 6) * 140
    if (!hasPosition) fallback += 1

    const attrs: Record<string, unknown> = {}
    if (raw.name) attrs['name'] = raw.name
    if (raw.kind === 'place') attrs['tokens'] = raw.tokens ?? 0

    const node: ModelNode = makeNode({
      type: raw.kind === 'place' ? PLACE : TRANSITION,
      // PNML gives the centre, our model the top left corner.
      x: cx - size / 2,
      y: cy - size / 2,
      width: size,
      height: size,
      attrs
    })
    doc = execute(doc, { kind: 'createNode', node }).doc
    idMap.set(raw.id, node.id)
  }

  for (const raw of edges) {
    const source = idMap.get(raw.source)
    const target = idMap.get(raw.target)
    if (!source || !target) {
      warnings.push(`Arc “${raw.id}” refers to an element that was not imported.`)
      continue
    }
    const attrs: Record<string, unknown> = {}
    if (raw.weight && raw.weight > 1) attrs['weight'] = raw.weight
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge('petri:Arc', source, target, [], attrs) }).doc
  }

  return { document: doc, title: netName || 'Imported net', warnings }
}
