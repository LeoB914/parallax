import type { Attrs, ModelDocument } from '../../model/types'
import type { LanguagePack, SimulationState } from '../types'
import { ARC, PLACE, TRANSITION, canConnect, isInhibitor, isPlace, isTransition, weightOf } from './rules'
import { SHAPES } from './shapes'
import { enabledTransitions, fire, initialMarking, totalTokens } from './simulation'
import { validate } from './rules'

/**
 * The Petri net language pack.
 *
 * The smallest of the five notations -- place, transition, arc -- and the
 * only one with executable meaning. That makes it the target the other
 * notations can later be mapped onto to become checkable.
 */

export const petriPack: LanguagePack = {
  id: 'petri',
  shapes: SHAPES,
  edges: {
    [ARC]: { label: 'Arc', marker: 'sequence' }
  },
  defaultEdgeType: ARC,
  flowDirection: 'horizontal',
  paletteGroups: [{ title: 'Net', types: [PLACE, TRANSITION] }],

  canConnect: (doc, source, target, _edgeType) => canConnect(doc, source, target),
  inferEdgeType: () => ARC,

  // Inhibitor arcs end in a circle instead of an arrowhead.
  edgeMarkers: (edge) => (isInhibitor(edge) ? { end: 'inhibitor' } : {}),

  isContainer: () => false,
  canAttach: () => false,
  isBackdrop: () => false,

  validate,
  variantsOf: () => [],

  /** Weight and inhibition are shown on the arc -- in the model they are attributes. */
  edgeLabel: (edge) => {
    const weight = weightOf(edge)
    const name = typeof edge.attrs['name'] === 'string' ? (edge.attrs['name'] as string) : ''
    const parts = [weight > 1 ? String(weight) : '', name].filter(Boolean)
    return parts.join(' ')
  },

  renderProperties: ({ element, setAttrs }) => {
    // Arcs: weight and inhibition
    if (!('width' in element)) {
      if (element.type !== ARC) return null
      const weight = typeof element.attrs['weight'] === 'number' ? (element.attrs['weight'] as number) : 1
      return (
        <>
          <label className="field">
            <span className="field__label">Weight</span>
            <input
              className="field__input"
              type="number"
              min={1}
              value={weight}
              onChange={(e) => setAttrs({ weight: Math.max(1, Number(e.target.value) || 1) }, 'Change weight')}
            />
          </label>
          <label className="toggle" title="Fires only while the place holds fewer tokens than the weight.">
            <input
              type="checkbox"
              checked={element.attrs['inhibitor'] === true}
              onChange={(e) => setAttrs({ inhibitor: e.target.checked }, 'Change inhibitor arc')}
            />
            <span>Inhibitor arc</span>
          </label>
        </>
      )
    }

    if (isPlace(element.type)) {
      const tokens = typeof element.attrs['tokens'] === 'number' ? (element.attrs['tokens'] as number) : 0
      const capacity = element.attrs['capacity']
      return (
        <>
          <label className="field">
            <span className="field__label">Tokens (initial marking)</span>
            <input
              className="field__input"
              type="number"
              min={0}
              value={tokens}
              onChange={(e) => setAttrs({ tokens: Math.max(0, Math.floor(Number(e.target.value) || 0)) }, 'Change tokens')}
            />
          </label>
          <label className="field">
            <span className="field__label">Capacity (empty = unlimited)</span>
            <input
              className="field__input"
              type="number"
              min={1}
              value={typeof capacity === 'number' ? capacity : ''}
              placeholder="unlimited"
              onChange={(e) => {
                const value = e.target.value.trim()
                setAttrs({ capacity: value === '' ? undefined : Math.max(1, Math.floor(Number(value) || 1)) }, 'Change capacity')
              }}
            />
          </label>
        </>
      )
    }

    return null
  },

  defaultName: (type) => (type === TRANSITION ? 'Transition' : type === PLACE ? 'Place' : ''),

  simulation: {
    initial: (doc: ModelDocument) => initialMarking(doc),
    enabled: (doc, state) => enabledTransitions(doc, state as Record<string, number>),
    fire: (doc, state, id) => fire(doc, state as Record<string, number>, id),

    overlay: (doc, state, enabled): Record<string, Attrs> => {
      const ready = new Set(enabled)
      const result: Record<string, Attrs> = {}
      for (const node of Object.values(doc.nodes)) {
        // The current marking replaces the initial marking only in the rendering --
        // the model stays untouched.
        if (isPlace(node.type)) result[node.id] = { tokens: state[node.id] ?? 0 }
        else if (isTransition(node.type) && ready.has(node.id)) result[node.id] = { enabled: true }
      }
      return result
    },

    summary: (_doc, state: SimulationState, enabled) => {
      const tokens = totalTokens(state as Record<string, number>)
      if (enabled.length === 0) return `${tokens} tokens · deadlocked`
      return `${tokens} tokens · ${enabled.length} enabled`
    }
  }
}
