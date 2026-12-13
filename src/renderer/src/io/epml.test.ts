import { beforeEach, describe, expect, it } from 'vitest'
import {
  CONTROL_FLOW,
  EVENT,
  FUNCTION,
  INFO,
  INFORMATION_FLOW,
  ORG_ASSIGNMENT,
  ORG_UNIT,
  PATH,
  XOR,
  validate
} from '../language/epc/rules'
import { execute } from '../model/commands'
import { makeEdge, makeNode } from '../model/edits'
import { resetIds } from '../model/ids'
import { type ModelDocument, type ModelNode, emptyDocument } from '../model/types'
import { documentToEpml, epmlToDocument } from './epml'

beforeEach(() => resetIds())

function sample() {
  let doc = emptyDocument('epc')
  const add = (type: string, y: number, attrs: Record<string, unknown> = {}): ModelNode => {
    const node = makeNode({ type, x: 100, y, width: 140, height: 60, attrs })
    doc = execute(doc, { kind: 'createNode', node }).doc
    return node
  }
  const start = add(EVENT, 0, { name: 'Order <received> & checked' })
  const check = add(FUNCTION, 100, { name: 'Check order', linkedProcess: 'Order check' })
  const end = add(EVENT, 200, { name: 'Order checked' })
  const next = add(PATH, 300, { name: 'Shipping', linkedProcess: 'Shipping' })
  const clerk = add(ORG_UNIT, 100, { name: 'Sales' })
  const data = add(INFO, 100, { name: 'Order' })
  const link = (a: ModelNode, b: ModelNode, type = CONTROL_FLOW) => {
    doc = execute(doc, { kind: 'createEdge', edge: makeEdge(type, a.id, b.id) }).doc
  }
  link(start, check)
  link(check, end)
  link(end, next)
  link(clerk, check, ORG_ASSIGNMENT)
  link(data, check, INFORMATION_FLOW)
  return doc
}

const byName = (doc: ModelDocument, name: string) => Object.values(doc.nodes).find((n) => n.attrs['name'] === name)!

describe('EPML', () => {
  it('survives a round trip', () => {
    const original = sample()
    const { xml, warnings } = documentToEpml(original, 'Order handling')
    expect(warnings).toEqual([])
    expect(xml).toContain('<epml:epml xmlns:epml="http://www.epml.de">')
    expect(xml).toContain('&lt;received&gt; &amp; checked')

    const { document, title } = epmlToDocument(xml)
    expect(title).toBe('Order handling')
    expect(Object.keys(document.nodes)).toHaveLength(6)
    expect(Object.values(document.edges).map((e) => e.type).sort()).toEqual(
      [CONTROL_FLOW, CONTROL_FLOW, CONTROL_FLOW, INFORMATION_FLOW, ORG_ASSIGNMENT].sort()
    )
    const check = byName(document, 'Check order')
    expect(check).toMatchObject({ type: FUNCTION, x: 100, y: 100, width: 140, height: 60 })
    expect(check.attrs['linkedProcess']).toBe('Order check')
    expect(byName(document, 'Order <received> & checked').type).toBe(EVENT)
    expect(validate(document).filter((p) => p.severity === 'error')).toEqual([])
  })

  it('reads hierarchy links, definitions and relations of other tools', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<epml:epml xmlns:epml="http://www.epml.de">
  <coordinates xOrigin="leftToRight" yOrigin="topToBottom"/>
  <definitions>
    <definition defId="001"><name>Not all
      Products in Cart</name></definition>
  </definitions>
  <directory name="Root">
    <epc epcId="1" name="Online Shopping">
      <event id="1"><name>Start</name><graphics><position x="10" y="20" width="100" height="40"/></graphics></event>
      <function id="2"><name>Search Product</name><toProcess linkToEpcId="2"/></function>
      <event id="3" defRef="001"/>
      <xor id="4"/>
      <participant id="5"><name>Customer</name></participant>
      <arc id="10"><flow source="1" target="2"/><graphics><position x="0" y="0"/><position x="5" y="5"/></graphics></arc>
      <arc id="11"><flow source="2" target="4"/></arc>
      <arc id="12"><flow source="4" target="3"/></arc>
      <relation from="2" to="5"/>
    </epc>
    <epc epcId="2" name="Search Product"><event id="1"><name>Other</name></event></epc>
  </directory>
</epml:epml>`
    const { document, title, warnings } = epmlToDocument(xml)
    expect(title).toBe('Online Shopping')
    expect(Object.values(document.nodes).map((n) => n.type).sort()).toEqual([EVENT, EVENT, FUNCTION, ORG_UNIT, XOR].sort())
    expect(byName(document, 'Start')).toMatchObject({ x: 10, y: 20, width: 100, height: 40 })
    expect(byName(document, 'Search Product').attrs['linkedProcess']).toBe('Search Product')
    expect(byName(document, 'Not all Products in Cart').type).toBe(EVENT)
    expect(Object.values(document.edges).filter((e) => e.type === ORG_ASSIGNMENT)).toHaveLength(1)
    expect(warnings.some((w) => /only the first/.test(w))).toBe(true)
    expect(warnings.some((w) => /no position/.test(w))).toBe(true)
  })

  it('rejects files without an EPC', () => {
    expect(() => epmlToDocument('<epml xmlns="http://www.epml.de"><directory name="Root"/></epml>')).toThrow(/no EPC/)
  })
})
