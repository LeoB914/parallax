import { beforeEach, describe, expect, it } from 'vitest'
import { PLACE, TRANSITION } from '../language/petri/rules'
import { enabledTransitions, initialMarking } from '../language/petri/simulation'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { resetIds } from '../model/ids'
import { type Attrs, type ModelDocument, type ModelNode, emptyDocument } from '../model/types'
import { documentToPnml, pnmlToDocument } from './pnml'

beforeEach(() => resetIds())

function net(): ModelDocument {
  let doc = emptyDocument('petri')
  const add = (n: ModelNode) => {
    doc = execute(doc, { kind: 'createNode', node: n }).doc
    return n
  }
  const place = (x: number, y: number, name: string, tokens = 0, extra: Attrs = {}) =>
    add(makeNode({ type: PLACE, x, y, width: 48, height: 48, attrs: { name, tokens, ...extra } }))
  const transition = (x: number, y: number, name: string) =>
    add(makeNode({ type: TRANSITION, x, y, width: 48, height: 48, attrs: { name } }))

  const job = place(0, 0, 'Job open', 2)
  const free = place(0, 150, 'Worker free', 1)
  const begin = transition(150, 75, 'Start work')
  const inProgress = place(300, 75, 'In progress')
  const finished = transition(450, 75, 'Finish')
  const done = place(600, 75, 'Done')

  for (const [a, b, attrs] of [
    [job, begin, {}],
    [free, begin, {}],
    [begin, inProgress, {}],
    [inProgress, finished, {}],
    [finished, done, { weight: 2 }],
    [finished, free, {}]
  ] as [ModelNode, ModelNode, Attrs][]) {
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge('petri:Arc', a.id, b.id, [], attrs) }).doc
  }
  return doc
}

describe('PNML-Export', () => {
  it('writes a valid P/T net with namespace and net type', () => {
    const { xml } = documentToPnml(net(), 'Order handling')
    expect(xml).toContain('<?xml version="1.0"')
    expect(xml).toContain('xmlns="http://www.pnml.org/version-2009/grammar/pnml"')
    expect(xml).toContain('type="http://www.pnml.org/version-2009/grammar/ptnet"')
    expect(xml).toContain('<name><text>Order handling</text></name>')
  })

  it('writes places, transitions, arcs, marking and weight', () => {
    const { xml } = documentToPnml(net(), 'X')
    expect((xml.match(/<place /g) ?? [])).toHaveLength(4)
    expect((xml.match(/<transition /g) ?? [])).toHaveLength(2)
    expect((xml.match(/<arc /g) ?? [])).toHaveLength(6)
    expect(xml).toContain('<initialMarking><text>2</text></initialMarking>')
    expect(xml).toContain('<inscription><text>2</text></inscription>')
  })

  it('writes positions as centre, not as corner', () => {
    const { xml } = documentToPnml(net(), 'X')
    // The first place lies at (0,0) and is 48 in size -> centre (24,24).
    expect(xml).toContain('<position x="24" y="24"/>')
  })

  it('reports what core PNML cannot represent', () => {
    let doc = emptyDocument('petri')
    const p = makeNode({ type: PLACE, x: 0, y: 0, width: 48, height: 48, attrs: { name: 'Puffer', tokens: 0, capacity: 3 } })
    const t = makeNode({ type: TRANSITION, x: 100, y: 0, width: 48, height: 48 })
    doc = execute(doc, { kind: 'createNode', node: p }).doc
    doc = execute(doc, { kind: 'createNode', node: t }).doc
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge('petri:Arc', p.id, t.id, [], { inhibitor: true }) }).doc

    const { warnings } = documentToPnml(doc, 'X')
    // Deliberately checked without umlauts: file systems normalise umlauts
    // differently, and no test should fail because of that.
    expect(warnings.join(' ')).toMatch(/capacity/)
    expect(warnings.join(' ')).toMatch(/inhibitor/)
  })

  it('escapes special characters in names', () => {
    let doc = emptyDocument('petri')
    doc = execute(doc, {
      kind: 'createNode',
      node: makeNode({ type: PLACE, x: 0, y: 0, width: 48, height: 48, attrs: { name: 'A & B < C' } })
    }).doc
    expect(documentToPnml(doc, 'X').xml).toContain('A &amp; B &lt; C')
  })
})

describe('round trip', () => {
  it('keeps structure, names, marking, weights and positions', () => {
    const original = net()
    const { xml } = documentToPnml(original, 'Order handling')
    const reloaded = pnmlToDocument(xml)
    const doc = reloaded.document

    expect(reloaded.title).toBe('Order handling')
    expect(Object.keys(doc.nodes)).toHaveLength(Object.keys(original.nodes).length)
    expect(Object.keys(doc.edges)).toHaveLength(Object.keys(original.edges).length)

    const job = Object.values(doc.nodes).find((n) => n.attrs['name'] === 'Job open')!
    expect(job.type).toBe(PLACE)
    expect(job.attrs['tokens']).toBe(2)
    expect({ x: job.x, y: job.y }).toEqual({ x: 0, y: 0 })

    const heavy = Object.values(doc.edges).find((e) => e.attrs['weight'] === 2)
    expect(heavy).toBeDefined()
  })

  it('behaves like the original when firing', () => {
    // The actual proof: not only the shape arrives, but the meaning.
    const original = net()
    const doc = pnmlToDocument(documentToPnml(original, 'X').xml).document

    const readyBefore = enabledTransitions(original, initialMarking(original))
      .map((id) => original.nodes[id]!.attrs['name'])
      .sort()
    const readyAfter = enabledTransitions(doc, initialMarking(doc))
      .map((id) => doc.nodes[id]!.attrs['name'])
      .sort()

    expect(readyAfter).toEqual(readyBefore)
    expect(readyAfter).toEqual(['Start work'])
  })

  it('copes with foreign PNML files without positions', () => {
    const foreign = `<?xml version="1.0"?>
<pnml xmlns="http://www.pnml.org/version-2009/grammar/pnml">
  <net id="n" type="http://www.pnml.org/version-2009/grammar/ptnet">
    <page id="p">
      <place id="s1"><name><text>Start</text></name><initialMarking><text>1</text></initialMarking></place>
      <transition id="t1"><name><text>Tun</text></name></transition>
      <place id="s2"><name><text>End</text></name></place>
      <arc id="a1" source="s1" target="t1"/>
      <arc id="a2" source="t1" target="s2"/>
    </page>
  </net>
</pnml>`
    const result = pnmlToDocument(foreign)
    expect(Object.keys(result.document.nodes)).toHaveLength(3)
    expect(result.warnings.length).toBeGreaterThan(0)
    // Despite the missing layout the net must be able to fire.
    expect(enabledTransitions(result.document, initialMarking(result.document))).toHaveLength(1)
  })

  it('copes with namespace prefixes', () => {
    const withPrefix = `<?xml version="1.0"?>
<pnml:pnml xmlns:pnml="http://www.pnml.org/version-2009/grammar/pnml">
  <pnml:net id="n" type="http://www.pnml.org/version-2009/grammar/ptnet">
    <pnml:page id="p">
      <pnml:place id="s1"><pnml:initialMarking><pnml:text>3</pnml:text></pnml:initialMarking></pnml:place>
    </pnml:page>
  </pnml:net>
</pnml:pnml>`
    const doc = pnmlToDocument(withPrefix).document
    expect(Object.values(doc.nodes)[0]!.attrs['tokens']).toBe(3)
  })

  it('rejects files without a net', () => {
    expect(() => pnmlToDocument('<pnml><net id="n"></net></pnml>')).toThrow(/no Petri net/)
  })
})
