import type { LanguagePack, PaletteVariant } from '../types'
import { NOTATIONS, notationByKey } from './notations'
import {
  ATTRIBUTE,
  ENTITY,
  HAS,
  PARTICIPATION,
  RELATIONSHIP,
  WEAK_ENTITY,
  WEAK_RELATIONSHIP,
  canConnect,
  cardinalityLabel,
  cardinalityMarkers,
  entitySideOf,
  inferEdgeType,
  isAttribute,
  isEntity,
  maxOf,
  minOf,
  notationOf,
  validate
} from './rules'
import { SHAPES } from './shapes'

/**
 * The ERM language pack.
 *
 * The real appeal of this notation is that the same model is read in three
 * notations. Here they are not three models but three renderings of the
 * same one -- switchable in the model properties.
 */

const ATTRIBUTE_VARIANTS: readonly PaletteVariant[] = [
  { key: 'normal', label: 'Simple', attrs: {} },
  { key: 'key', label: 'Key', attrs: { key: true } },
  { key: 'multi', label: 'Multivalued', attrs: { multi: true } },
  { key: 'derived', label: 'Derived', attrs: { derived: true } }
]

const DATA_TYPES = [
  'VARCHAR(255)',
  'VARCHAR(50)',
  'INTEGER',
  'BIGINT',
  'DECIMAL(10,2)',
  'BOOLEAN',
  'DATE',
  'TIMESTAMP',
  'TEXT'
]

export const ermPack: LanguagePack = {
  id: 'erm',
  shapes: SHAPES,
  edges: {
    // Both edge types are undirected -- the ERM knows no direction of flow.
    [PARTICIPATION]: { label: 'Participation', marker: 'none' },
    [HAS]: { label: 'Attribute link', marker: 'none' }
  },
  defaultEdgeType: PARTICIPATION,
  flowDirection: 'horizontal',
  paletteGroups: [
    { title: 'Entities', types: [ENTITY, WEAK_ENTITY] },
    { title: 'Relationships', types: [RELATIONSHIP, WEAK_RELATIONSHIP] },
    { title: 'Attribute', types: [ATTRIBUTE] }
  ],

  canConnect,
  inferEdgeType,
  isContainer: () => false,
  canAttach: () => false,
  isBackdrop: () => false,
  validate,

  variantsOf: (type) => (type === ATTRIBUTE ? ATTRIBUTE_VARIANTS : []),

  /** The cardinality, in the document's notation. */
  edgeLabel: (edge, doc) =>
    edge.type === PARTICIPATION ? cardinalityLabel(doc, edge, notationOf(doc)) : '',

  /** It belongs at the entity end, not in the middle of the edge. */
  edgeLabelAnchor: (edge, doc) => {
    if (edge.type !== PARTICIPATION) return 'middle'
    const source = doc.nodes[edge.source]
    return source && isEntity(source.type) ? 'source' : 'target'
  },

  /** Symbols at the ends -- which ones is decided by the chosen notation. */
  edgeMarkers: (edge, doc) =>
    edge.type === PARTICIPATION ? cardinalityMarkers(doc, edge, notationOf(doc)) : {},

  defaultName: (type) => {
    switch (type) {
      case ENTITY:
      case WEAK_ENTITY:
        return 'Entity'
      case RELATIONSHIP:
      case WEAK_RELATIONSHIP:
        return 'belongs to'
      case ATTRIBUTE:
        return 'Attribute'
      default:
        return ''
    }
  },

  /** The notation belongs to the diagram, not to an element in it. */
  renderDocumentProperties: ({ doc, setAttrs }) => (
    <label className="field">
      <span className="field__label">Notation</span>
      <select
        className="field__input field__select"
        value={notationOf(doc)}
        onChange={(e) => setAttrs({ notation: e.target.value }, 'Change notation')}
      >
        {NOTATIONS.map((n) => (
          <option key={n.key} value={n.key}>
            {n.label}
          </option>
        ))}
      </select>
      <p className="t-caption sheet__hint">{notationByKey(notationOf(doc)).hint}</p>
    </label>
  ),

  renderProperties: ({ element, doc, setAttrs }) => {
    // Edges: cardinality of participation
    if (!('width' in element)) {
      if (element.type !== PARTICIPATION) return null
      const entity = entitySideOf(doc, element)
      return (
        <>
          <div className="field">
            <span className="field__label">Participation of</span>
            <div className="field__static">
              {(entity?.attrs['name'] as string) || 'unknown'}
            </div>
          </div>
          <div className="custom__row">
            <label className="field">
              <span className="field__label">Minimum</span>
              <select
                className="field__input field__select"
                value={String(minOf(element))}
                onChange={(e) => setAttrs({ min: Number(e.target.value) }, 'Change cardinality')}
              >
                <option value="0">0 (optional)</option>
                <option value="1">1 (mandatory)</option>
              </select>
            </label>
            <label className="field">
              <span className="field__label">Maximum</span>
              <select
                className="field__input field__select"
                value={maxOf(element) === 1 ? '1' : 'n'}
                onChange={(e) =>
                  setAttrs({ max: e.target.value === '1' ? 1 : 'n' }, 'Change cardinality')
                }
              >
                <option value="1">1</option>
                <option value="n">n (many)</option>
              </select>
            </label>
          </div>
          <p className="t-caption sheet__hint">
            This is the participation of this entity in the relationship (min-max reading).
            Chen and crow’s foot notation are derived from it.
          </p>
        </>
      )
    }

    if (isAttribute(element.type)) {
      const datatype =
        typeof element.attrs['datatype'] === 'string' ? (element.attrs['datatype'] as string) : 'VARCHAR(255)'
      return (
        <>
          <label className="toggle">
            <input
              type="checkbox"
              checked={element.attrs['key'] === true}
              onChange={(e) => setAttrs({ key: e.target.checked }, 'Change key')}
            />
            <span>Key attribute</span>
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={element.attrs['multi'] === true}
              onChange={(e) => setAttrs({ multi: e.target.checked }, 'Change multivalued')}
            />
            <span>Multivalued</span>
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={element.attrs['derived'] === true}
              onChange={(e) => setAttrs({ derived: e.target.checked }, 'Change derived')}
            />
            <span>Derived</span>
          </label>
          <label className="field">
            <span className="field__label">Data type (for SQL export)</span>
            <select
              className="field__input field__select"
              value={DATA_TYPES.includes(datatype) ? datatype : 'VARCHAR(255)'}
              onChange={(e) => setAttrs({ datatype: e.target.value }, 'Change data type')}
            >
              {DATA_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </>
      )
    }

    if (isEntity(element.type)) {
      return (
        <p className="t-caption sheet__hint">
          Attributes are created as elements of their own and connected to the entity.
        </p>
      )
    }

    return null
  }
}
