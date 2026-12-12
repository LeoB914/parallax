import type { ModelNode } from '../model/types'
import { CUSTOM_PREFIX, type CustomElement, TINTS, isCustomType } from '../state/settings'
import type { LanguagePack, ShapeDefinition } from './types'

/**
 * Hooks user-defined elements into a language pack.
 *
 * The core did not have to be touched for this: a user-defined element is
 * one more shape definition, nothing else. They are excluded from semantic
 * validation -- the tool cannot know their meaning and would otherwise
 * invent rules.
 */

const line = {
  stroke: 'var(--shape-stroke)',
  strokeWidth: 1.6,
  vectorEffect: 'non-scaling-stroke' as const
}

function tintCss(key: string): string {
  return TINTS.find((t) => t.key === key)?.css ?? 'var(--tint-neutral)'
}

export function customShape(element: CustomElement): ShapeDefinition {
  const fill = tintCss(element.tint)

  const render = (node: ModelNode) => {
    const w = node.width
    const h = node.height
    switch (element.base) {
      case 'circle':
        return <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 1} ry={h / 2 - 1} fill={fill} {...line} />
      case 'diamond':
        return <path d={`M${w / 2} 0 L${w} ${h / 2} L${w / 2} ${h} L0 ${h / 2} Z`} fill={fill} {...line} />
      case 'hexagon': {
        const k = Math.min(18, h / 2)
        return (
          <path
            d={`M${k} 0 H${w - k} L${w} ${h / 2} L${w - k} ${h} H${k} L0 ${h / 2} Z`}
            fill={fill}
            {...line}
          />
        )
      }
      case 'roundRect':
        return <rect x={0} y={0} width={w} height={h} rx={12} ry={12} fill={fill} {...line} />
      default:
        return <rect x={0} y={0} width={w} height={h} fill={fill} {...line} />
    }
  }

  return {
    label: element.label || 'Custom element',
    defaultSize: { width: element.width, height: element.height },
    resizable: true,
    labelPlacement: element.labelPlacement,
    render
  }
}

export function customType(element: CustomElement): string {
  return `${CUSTOM_PREFIX}${element.id}`
}

/**
 * Returns the language pack with the user-defined elements of that language.
 * Without user-defined elements the unchanged pack is returned.
 */
export function withCustomElements(pack: LanguagePack, all: readonly CustomElement[]): LanguagePack {
  const custom = all.filter((e) => e.language === pack.id)
  if (custom.length === 0) return pack

  const shapes = { ...pack.shapes }
  for (const element of custom) shapes[customType(element)] = customShape(element)

  return {
    ...pack,
    shapes,
    paletteGroups: [...pack.paletteGroups, { title: 'Custom', types: custom.map(customType) }],
    ...(pack.paletteGroupsFor
      ? {
          paletteGroupsFor: (doc) => [
            ...pack.paletteGroupsFor!(doc),
            { title: 'Custom', types: custom.map(customType) }
          ]
        }
      : {}),

    // User-defined elements may be connected to anything -- only the user knows
    // which rules should apply.
    canConnect: (doc, source, target, edgeType) =>
      isCustomType(source.type) || isCustomType(target.type)
        ? { ok: source.id !== target.id, reason: 'An element cannot be connected to itself' }
        : pack.canConnect(doc, source, target, edgeType),

    inferEdgeType: (doc, source, target) =>
      isCustomType(source.type) || isCustomType(target.type)
        ? pack.defaultEdgeType
        : pack.inferEdgeType(doc, source, target),

    // Suppress findings about user-defined elements.
    validate: (doc) =>
      pack.validate(doc).filter((problem) => {
        const node = doc.nodes[problem.elementId]
        if (node) return !isCustomType(node.type)
        const edge = doc.edges[problem.elementId]
        if (!edge) return true
        return !isCustomType(doc.nodes[edge.source]?.type ?? '') && !isCustomType(doc.nodes[edge.target]?.type ?? '')
      }),

    variantsOf: (type) => (isCustomType(type) ? [] : pack.variantsOf(type)),
    defaultName: (type) => (isCustomType(type) ? (shapes[type]?.label ?? '') : pack.defaultName(type))
  }
}
