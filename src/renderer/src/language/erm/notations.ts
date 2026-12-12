import type { ModelDocument, ModelEdge } from '../../model/types'

/**
 * The notations of the entity-relationship model.
 *
 * Deliberately an open list instead of a fixed set of cases: there are far
 * more notations in use than three -- Chen, min-max, crow's foot, UML
 * multiplicities, Barker, IDEF1X, Arrow -- and which one applies in-house or
 * in the textbook is not for this program to decide. Adding another one
 * means: create an entry that answers two questions -- what goes on the
 * edge, and what goes on its ends.
 *
 * The difference between the notations is not the spelling but the reading
 * direction:
 *
 *  - "here" (min-max): in how many relationships does a single element of
 *    this entity take part?
 *  - "across" (Chen, crow's foot, UML): how many elements of the other side
 *    belong to one element of this entity?
 *
 * Only the min-max value is stored because it is the most precise;
 * everything else is computed from it. Every notation states itself which
 * side it reads.
 */

export interface Cardinality {
  min: number
  max: 1 | 'n'
}

/** Everything a notation needs to draw a participation edge. */
export interface NotationContext {
  doc: ModelDocument
  edge: ModelEdge
  /** The value on this edge itself -- the "here" reading. */
  own: Cardinality
  /**
   * The value of the other side -- the "across" reading. Only determined for
   * binary relationships; for n-ary ones it is not defined.
   */
  opposite: Cardinality | null
  /** Position of this edge among all participations of the relationship. */
  index: number
  count: number
}

export interface EndMarkers {
  start?: string
  end?: string
}

export interface ErmNotation {
  key: string
  label: string
  /** One sentence explaining the reading -- shown as a hint in the UI. */
  hint: string
  /** Text on the edge, or empty. */
  text: (ctx: NotationContext) => string
  /** Symbol shape at the entity end, or nothing. */
  markers?: (ctx: NotationContext) => EndMarkers
}

/** The cardinality shown by a notation that reads "across". */
function over(ctx: NotationContext): Cardinality {
  return ctx.opposite ?? ctx.own
}

export const NOTATIONS: readonly ErmNotation[] = [
  {
    key: 'chen',
    label: 'Chen (1:n)',
    hint: 'Read across: how many elements of the other side belong to one?',
    text: (ctx) => {
      const { max } = over(ctx)
      if (max === 1) return '1'
      // M only appears where both sides are "many" -- for 1:n it is N, no matter
      // on which side the many end is.
      const bothMany = ctx.count === 2 && ctx.opposite !== null && ctx.own.max === 'n' && ctx.opposite.max === 'n'
      return bothMany && ctx.index === 1 ? 'M' : 'N'
    }
  },

  {
    key: 'minmax',
    label: 'Min-Max ((min,max))',
    hint: 'Read here: in how many relationships does an element take part?',
    text: (ctx) => `(${ctx.own.min},${ctx.own.max === 'n' ? 'n' : '1'})`
  },

  {
    key: 'crowsfoot',
    label: 'Crow’s foot (Information Engineering)',
    hint: 'Read across: bar for one, crow’s foot for many, circle for optional.',
    text: () => '',
    markers: (ctx) => {
      const { min, max } = over(ctx)
      const token = `cf-${max === 'n' ? 'many' : 'one'}${min === 0 ? '-opt' : ''}`
      return entitySide(ctx, token)
    }
  },

  {
    key: 'uml',
    label: 'UML multiplicities (0..*)',
    hint: 'Read across, written as in UML: 1, 0..1, 1..*, 0..*.',
    text: (ctx) => {
      const { min, max } = over(ctx)
      if (max === 1) return min === 1 ? '1' : '0..1'
      return min === 1 ? '1..*' : '0..*'
    }
  },

  {
    key: 'barker',
    label: 'Barker (crow’s foot with optionality)',
    hint: 'Like crow’s foot, but mandatory participation is also written as text.',
    text: (ctx) => (ctx.own.min === 1 ? 'must' : 'may'),
    markers: (ctx) => {
      const { min, max } = over(ctx)
      const token = `cf-${max === 'n' ? 'many' : 'one'}${min === 0 ? '-opt' : ''}`
      return entitySide(ctx, token)
    }
  },

  {
    key: 'none',
    label: 'No cardinality',
    hint: 'Structure only — useful for a first draft.',
    text: () => ''
  }
]

/** Symbols belong at the end where the entity hangs. */
function entitySide(ctx: NotationContext, token: string): EndMarkers {
  const source = ctx.doc.nodes[ctx.edge.source]
  const isSource = source?.type === 'erm:Entity' || source?.type === 'erm:WeakEntity'
  return isSource ? { start: token } : { end: token }
}

const BY_KEY = new Map(NOTATIONS.map((n) => [n.key, n]))

export function notationByKey(key: string): ErmNotation {
  return BY_KEY.get(key) ?? NOTATIONS[0]!
}
