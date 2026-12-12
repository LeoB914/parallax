import { routeOrthogonal } from '../../model/geometry'
import type { LanguagePack } from '../types'
import { STEREOTYPES, canConnect, inferEdgeType } from './connect'
import {
  ASYNC_MESSAGE,
  CONNECTOR,
  CREATE_MESSAGE,
  DELETE_MESSAGE,
  DEPLOY,
  EXTEND,
  INCLUDE,
  KINDS,
  MESSAGE,
  MESSAGE_TYPES,
  REPLY,
  TRANSITION,
  kindOf
} from './kinds'
import {
  AGGREGATION,
  ASSOCIATION,
  CLASS,
  COMPOSITION,
  DEPENDENCY,
  EDGE_LABELS,
  ENUMERATION,
  GENERALIZATION,
  INTERFACE,
  NOTE,
  PACKAGE,
  REALIZATION,
  isClassifier
} from './rules'
import { SHAPES, requiredHeight } from './shapes'
import {
  ACTION,
  ACTOR,
  ARTIFACT,
  COMPONENT,
  COMPOSITE_STATE,
  DECISION,
  DEPLOYMENT_NODE,
  FRAGMENT,
  HISTORY,
  LIFELINE,
  LIFELINE_HEAD,
  MORE_SHAPES,
  OBJECT,
  OBJECT_NODE,
  PORT,
  PROVIDED,
  REQUIRED,
  STATE,
  SYSTEM_BOUNDARY,
  USE_CASE
} from './shapes-more'
import { validate } from './validate'

/**
 * The UML language pack.
 *
 * UML is a family of diagram types, not one notation. Which type a model
 * has is a document property; the type decides palette, edge types, rules
 * and edge routing. The list of types is in `kinds.ts` -- another one is
 * added there as an entry.
 */

/** Operators of combined fragments according to the specification. */
const FRAGMENT_OPERATORS = [
  ['alt', 'alternatives'],
  ['opt', 'option'],
  ['loop', 'loop'],
  ['par', 'parallel'],
  ['break', 'break'],
  ['critical', 'critical region'],
  ['seq', 'weak sequencing'],
  ['strict', 'strict sequencing'],
  ['neg', 'invalid trace'],
  ['assert', 'mandatory trace'],
  ['ignore', 'ignore'],
  ['consider', 'consider'],
  ['ref', 'reference']
] as const

const ALL_EDGES = {
  [ASSOCIATION]: { label: 'Association', marker: 'none' },
  [AGGREGATION]: { label: 'Aggregation', marker: 'none', startMarker: 'diamond-hollow' },
  [COMPOSITION]: { label: 'Composition', marker: 'none', startMarker: 'diamond-filled' },
  [GENERALIZATION]: { label: 'Generalisation', marker: 'triangle' },
  [REALIZATION]: { label: 'Realisation', marker: 'triangle', dashed: true },
  [DEPENDENCY]: { label: 'Dependency', marker: 'open-arrow', dashed: true },

  // State and activity diagram
  [TRANSITION]: { label: 'Transition', marker: 'open-arrow' },

  // Sequence diagram: filled arrowhead synchronous, open asynchronous,
  // dashed the reply.
  [MESSAGE]: { label: 'Message (synchronous)', marker: 'sequence' },
  [ASYNC_MESSAGE]: { label: 'Message (asynchronous)', marker: 'open-arrow' },
  [REPLY]: { label: 'Reply', marker: 'open-arrow', dashed: true },
  [CREATE_MESSAGE]: { label: 'Create', marker: 'open-arrow', dashed: true },
  [DELETE_MESSAGE]: { label: 'Destroy', marker: 'sequence' },

  // Use case diagram
  [INCLUDE]: { label: '«include»', marker: 'open-arrow', dashed: true },
  [EXTEND]: { label: '«extend»', marker: 'open-arrow', dashed: true },

  // Structure
  [CONNECTOR]: { label: 'Connection', marker: 'none' },
  [DEPLOY]: { label: '«deploy»', marker: 'open-arrow', dashed: true }
} as const

const NAMES: Record<string, string> = {
  [CLASS]: 'Class',
  [INTERFACE]: 'Interface',
  [ENUMERATION]: 'Enumeration',
  [PACKAGE]: 'Package',
  [NOTE]: 'Annotation',
  [STATE]: 'State',
  [COMPOSITE_STATE]: 'Composite state',
  [ACTION]: 'Action',
  [OBJECT_NODE]: 'Object',
  [DECISION]: '',
  [ACTOR]: 'Actor',
  [USE_CASE]: 'Use case',
  [SYSTEM_BOUNDARY]: 'System',
  [LIFELINE]: 'object: Class',
  [OBJECT]: 'object: Class',
  [COMPONENT]: 'Component',
  [PORT]: '',
  [DEPLOYMENT_NODE]: 'Node',
  [ARTIFACT]: 'Artifact',
  [PROVIDED]: 'Interface',
  [REQUIRED]: 'Interface'
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * Distance by which the canvas shortens every edge at its target. Must equal
 * EDGE_END_INSET in canvas/graphics.tsx (not imported: packs do not depend on the canvas).
 */
const ARROW_INSET = 0.8
/** Width of the loop of a self-call. */
const LOOP_WIDTH = 46

function textField(
  labelText: string,
  value: string,
  hint: string,
  onChange: (value: string) => void
) {
  return (
    <label className="field">
      <span className="field__label">{labelText}</span>
      <textarea
        className="field__input field__textarea"
        rows={4}
        spellCheck={false}
        placeholder={hint}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function field(
  labelText: string,
  value: string,
  hint: string,
  onChange: (value: string) => void
) {
  return (
    <label className="field">
      <span className="field__label">{labelText}</span>
      <input
        className="field__input"
        placeholder={hint}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

export const umlPack: LanguagePack = {
  id: 'uml',
  shapes: { ...SHAPES, ...MORE_SHAPES },
  edges: ALL_EDGES,
  defaultEdgeType: ASSOCIATION,
  flowDirection: 'horizontal',
  paletteGroups: KINDS[0]!.palette,
  paletteGroupsFor: (doc) => kindOf(doc).palette,
  documentVariants: KINDS.map((k) => ({ key: k.key, label: k.short, attrs: { diagram: k.key } })),

  canConnect,
  inferEdgeType,
  validate,
  variantsOf: () => [],

  isContainer: (node) =>
    node.type === PACKAGE ||
    node.type === SYSTEM_BOUNDARY ||
    node.type === COMPOSITE_STATE ||
    node.type === DEPLOYMENT_NODE,

  // Ports sit on the border of their component -- like attached events in
  // BPMN.
  canAttach: (host, childType) =>
    childType === PORT && (host.type === COMPONENT || host.type === DEPLOYMENT_NODE),

  isBackdrop: (type) =>
    type === PACKAGE || type === SYSTEM_BOUNDARY || type === COMPOSITE_STATE || type === FRAGMENT,

  /**
   * Edge routing per diagram type.
   *
   * In the sequence diagram messages run horizontally at the height where they
   * were dropped -- the vertical axis is time there. Everywhere else routing
   * is orthogonal in the type's reading direction.
   */
  routeEdge: (doc, edge, source, target) => {
    const kind = kindOf(doc)
    if (kind.key !== 'sequence' || !MESSAGE_TYPES.includes(edge.type)) {
      return routeOrthogonal(source, target, kind.flow)
    }

    const from = source.x + source.width / 2
    const to = target.x + target.width / 2

    // The message stays between the heads and the feet of both lifelines --
    // otherwise it would hang in nothing.
    const upper = Math.max(source.y, target.y) + LIFELINE_HEAD + 10
    const bottom = Math.min(source.y + source.height, target.y + target.height) - 10
    const desired = typeof edge.attrs['y'] === 'number' ? (edge.attrs['y'] as number) : upper + 30
    const y = bottom > upper ? Math.min(Math.max(desired, upper), bottom) : upper

    if (edge.source === edge.target) {
      // Self-call: out to the right, a bit down and back.
      const right = from + LOOP_WIDTH
      return [
        { x: from, y },
        { x: right, y },
        { x: right, y: y + 28 },
        { x: from - ARROW_INSET, y: y + 28 }
      ]
    }

    // Extend by the arrowhead shortening so the arrow really touches the
    // lifeline.
    const direction = to >= from ? 1 : -1
    return [
      { x: from, y },
      { x: to + ARROW_INSET * direction, y }
    ]
  },

  /** The height where it was released is the time of the message. */
  onConnect: (doc, _source, _target, at) =>
    kindOf(doc).key === 'sequence' ? { y: Math.round(at.y) } : {},

  edgeLabel: (edge, doc) => {
    const kind = kindOf(doc)
    if (kind.key === 'state' || kind.key === 'activity') {
      // The usual notation: trigger [guard] / effect.
      const parts = [
        str(edge.attrs['trigger']),
        str(edge.attrs['guard']) ? `[${str(edge.attrs['guard'])}]` : '',
        str(edge.attrs['effect']) ? `/ ${str(edge.attrs['effect'])}` : ''
      ].filter((t) => t !== '')
      return parts.join(' ')
    }

    const stereotype = STEREOTYPES[edge.type] ?? ''
    const name = str(edge.attrs['name'])
    if (kind.key === 'sequence') {
      const num = str(edge.attrs['sequence'])
      return [num ? `${num}:` : '', stereotype, name].filter((t) => t !== '').join(' ')
    }
    return [stereotype, name].filter((t) => t !== '').join(' ')
  },

  edgeEndLabels: (edge, doc) => {
    const kind = kindOf(doc)
    if (kind.key !== 'class' && kind.key !== 'object' && kind.key !== 'usecase') return {}
    const start = [edge.attrs['sourceRole'], edge.attrs['sourceMultiplicity']]
      .filter((v): v is string => typeof v === 'string' && v !== '')
      .join(' ')
    const end = [edge.attrs['targetRole'], edge.attrs['targetMultiplicity']]
      .filter((v): v is string => typeof v === 'string' && v !== '')
      .join(' ')
    return { ...(start ? { start } : {}), ...(end ? { end } : {}) }
  },

  defaultName: (type) => NAMES[type] ?? '',

  /** The diagram type belongs to the model, not to a single element. */
  renderDocumentProperties: ({ doc, setAttrs }) => {
    const kind = kindOf(doc)
    const empty = doc.nodeOrder.length === 0
    return (
      <>
        <label className="field">
          <span className="field__label">Diagram type</span>
          <select
            className="field__input field__select"
            value={kind.key}
            onChange={(e) => setAttrs({ diagram: e.target.value }, 'Change diagram type')}
          >
            {KINDS.map((k) => (
              <option key={k.key} value={k.key}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <p className="t-caption sheet__hint">{kind.hint}</p>
        {!empty && (
          <p className="t-caption sheet__hint">
            Switching keeps the existing elements — they are then reported as not
            belonging to the diagram.
          </p>
        )}
      </>
    )
  },

  renderProperties: ({ element, doc, setAttrs, setType, resizeTo }) => {
    const kind = kindOf(doc)
    const value = (key: string) => str(element.attrs[key])

    // --- Edges ---
    if (!('width' in element)) {
      const kindChoice = kind.edgeTypes.length > 1 && (
        <label className="field">
          <span className="field__label">Relationship type</span>
          <select
            className="field__input field__select"
            value={element.type}
            onChange={(e) => setType?.(e.target.value)}
          >
            {kind.edgeTypes.map((t) => (
              <option key={t} value={t}>
                {EDGE_LABELS[t] ?? ALL_EDGES[t as keyof typeof ALL_EDGES]?.label ?? t}
              </option>
            ))}
          </select>
        </label>
      )

      if (kind.key === 'state' || kind.key === 'activity') {
        return (
          <>
            {kindChoice}
            {field('Trigger', value('trigger'), 'e.g. paid', (v) =>
              setAttrs({ trigger: v }, 'Change trigger', `tr:${element.id}`)
            )}
            {field('Guard', value('guard'), 'e.g. amount > 0', (v) =>
              setAttrs({ guard: v }, 'Change guard', `gd:${element.id}`)
            )}
            {field('Effect', value('effect'), 'e.g. sendReceipt()', (v) =>
              setAttrs({ effect: v }, 'Change effect', `ef:${element.id}`)
            )}
            <p className="t-caption sheet__hint">
              Written as <code>trigger [guard] / effect</code>. All three parts are
              optional.
            </p>
          </>
        )
      }

      if (kind.key === 'sequence') {
        return (
          <>
            {kindChoice}
            {field('Message', value('name'), 'e.g. book(amount)', (v) =>
              setAttrs({ name: v }, 'Change message', `nm:${element.id}`)
            )}
            {field('Number', value('sequence'), 'z. B. 1.2', (v) =>
              setAttrs({ sequence: v }, 'Change number', `sq:${element.id}`)
            )}
            <p className="t-caption sheet__hint">
              The height of a message is its time. To move it, draw the connection
              again.
            </p>
          </>
        )
      }

      const showsMultiplicity = kind.key === 'class' || kind.key === 'object'
      return (
        <>
          {kindChoice}
          {showsMultiplicity && (
            <div className="custom__row">
              {field('Source multiplicity', value('sourceMultiplicity'), 'e.g. 1 or 0..*', (v) =>
                setAttrs({ sourceMultiplicity: v }, 'Change multiplicity', `sm:${element.id}`)
              )}
              {field('Target multiplicity', value('targetMultiplicity'), 'e.g. 1 or 0..*', (v) =>
                setAttrs({ targetMultiplicity: v }, 'Change multiplicity', `tm:${element.id}`)
              )}
            </div>
          )}
        </>
      )
    }

    // --- Nodes ---
    switch (element.type) {
      case STATE:
        return (
          <>
            {textField(
              'Behaviours (one per line)',
              value('activities'),
              'entry / light on\ndo / check\nexit / light off',
              (v) => setAttrs({ activities: v }, 'Change behaviours', `act:${element.id}`)
            )}
            <p className="t-caption sheet__hint">
              Common keywords: <code>entry</code> on entering, <code>do</code>{' '}
              while in the state, <code>exit</code> on leaving.
            </p>
          </>
        )

      case OBJECT:
        return textField(
          'Values (one per line)',
          value('attributes'),
          'amount = 42\ncurrency = "EUR"',
          (v) => setAttrs({ attributes: v }, 'Change values', `val:${element.id}`)
        )

      case HISTORY:
        return (
          <>
            <label className="toggle">
              <input
                type="checkbox"
                checked={element.attrs['deep'] === true}
                onChange={(e) => setAttrs({ deep: e.target.checked }, 'Change deep history')}
              />
              <span>Deep history (H*)</span>
            </label>
            <p className="t-caption sheet__hint">
              Shallow history remembers only the top level, deep history the whole
              inner state.
            </p>
          </>
        )

      case FRAGMENT:
        return (
          <>
            <label className="field">
              <span className="field__label">Operator</span>
              <select
                className="field__input field__select"
                value={value('operator') || 'alt'}
                onChange={(e) => setAttrs({ operator: e.target.value }, 'Change operator')}
              >
                {FRAGMENT_OPERATORS.map(([key, meaning]) => (
                  <option key={key} value={key}>
                    {key} — {meaning}
                  </option>
                ))}
              </select>
            </label>
            {field('Guard', value('guard'), 'e.g. amount > 100', (v) =>
              setAttrs({ guard: v }, 'Change guard', `fg:${element.id}`)
            )}
          </>
        )

      default:
        break
    }

    // --- Classifiers ---
    if (!isClassifier(element.type)) return null

    const attribute = value('attributes')
    const operations = value('operations')

    /** Adjust the height after every change so nothing gets cut off. */
    const fitHeight = (next: { attributes?: string; operations?: string }) => {
      const intended = { ...element, attrs: { ...element.attrs, ...next } }
      resizeTo?.(element.width, Math.max(80, requiredHeight(intended)))
    }

    return (
      <>
        {element.type === CLASS && (
          <label className="toggle">
            <input
              type="checkbox"
              checked={element.attrs['isAbstract'] === true}
              onChange={(e) => setAttrs({ isAbstract: e.target.checked }, 'Change abstract')}
            />
            <span>Abstract</span>
          </label>
        )}

        {element.type !== INTERFACE &&
          textField(
            element.type === ENUMERATION ? 'Literals (one per line)' : 'Attributes (one per line)',
            attribute,
            element.type === ENUMERATION ? 'RED\nGREEN\nBLUE' : '- name: String\n+ age: int',
            (v) => {
              setAttrs({ attributes: v }, 'Change attributes', `attrs:${element.id}`)
              fitHeight({ attributes: v })
            }
          )}

        {element.type !== ENUMERATION &&
          textField('Operations (one per line)', operations, '+ compute(): double', (v) => {
            setAttrs({ operations: v }, 'Change operations', `ops:${element.id}`)
            fitHeight({ operations: v })
          })}

        <p className="t-caption sheet__hint">
          Prefix the visibility as usual: <code>+</code> public, <code>-</code> private,
          <code> #</code> protected.
        </p>
      </>
    )
  }
}
