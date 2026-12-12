import { describe, expect, it } from 'vitest'
import { documentToSvg } from '../io/svg'
import { execute } from '../model/commands'
import { makeNode } from '../model/edits'
import { type ModelDocument, emptyDocument } from '../model/types'
import { LANGUAGES } from '../state/languages'
import { packFor } from './registry'
import type { LanguagePack } from './types'

/**
 * Guarantees that must hold for every language pack.
 *
 * The core relies on them: whatever is in the palette must be drawable, and
 * the language decides about self-connections -- the canvas only asks.
 */
const all: [string, LanguagePack][] = LANGUAGES.filter((l) => l.status === 'building').map((l) => [
  l.id,
  packFor(l.id)
])

describe('language packs', () => {
  it.each(all)('%s: every palette type has a shape', (_id, pack) => {
    for (const group of pack.paletteGroups) {
      for (const type of group.types) {
        expect(pack.shapes[type], type).toBeDefined()
      }
    }
  })

  it.each(all)('%s: the default edge type is described', (_id, pack) => {
    expect(pack.edges[pack.defaultEdgeType]).toBeDefined()
  })

  it.each(all)('%s: every variant belongs to an existing type', (_id, pack) => {
    for (const group of pack.paletteGroups) {
      for (const type of group.types) {
        for (const variant of pack.variantsOf(type)) {
          expect(variant.key, `${type}/${variant.key}`).toBeTruthy()
        }
      }
    }
  })

  /**
   * The canvas lets an edge point back to its source and asks the language
   * pack about it. Except in UML -- reflexive association and self-call --
   * every language has to refuse that.
   */
  it.each(all.filter(([id]) => id !== 'uml'))('%s: rejects self-connections', (id, pack) => {
    const doc = emptyDocument(pack.id)
    for (const group of pack.paletteGroups) {
      for (const type of group.types) {
        const form = pack.shapes[type]!
        const node = makeNode({
          type: type,
          x: 0,
          y: 0,
          width: form.defaultSize.width,
          height: form.defaultSize.height,
          attrs: { ...form.defaultAttrs }
        })
        const kind = pack.inferEdgeType(doc, node, node)
        expect(pack.canConnect(doc, node, node, kind).ok, `${id}/${type}`).toBe(false)
      }
    }
  })

  /**
   * Actually draw every shape once. The SVG export uses the same drawing
   * building blocks as the screen -- whatever runs through here can also be
   * displayed.
   */
  it.each(all)('%s: every shape can be drawn', (id, pack) => {
    const variants = pack.documentVariants ?? [{ key: 'standard', label: '', attrs: {} }]
    for (const kind of variants) {
      let doc: ModelDocument = { ...emptyDocument(pack.id), attrs: kind.attrs }
      const groups = pack.paletteGroupsFor?.(doc) ?? pack.paletteGroups
      let x = 0
      for (const group of groups) {
        for (const type of group.types) {
          const form = pack.shapes[type]!
          doc = execute(doc, {
            kind: 'createNode',
            node: makeNode({
              type: type,
              x,
              y: 0,
              width: form.defaultSize.width,
              height: form.defaultSize.height,
              attrs: { name: 'Probe', ...form.defaultAttrs }
            })
          }).doc
          x += form.defaultSize.width + 40
        }
      }
      const { svg } = documentToSvg(doc, pack)
      expect(svg, `${id}/${kind.key}`).toContain('<svg')
      // Colour variables must be resolved, otherwise the file would be colourless.
      expect(svg, `${id}/${kind.key}`).not.toMatch(/var\(--/)
    }
  })
})
