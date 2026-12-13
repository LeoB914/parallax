import type { LanguagePack } from '../types'
import {
  AND,
  APP,
  APP_ASSIGNMENT,
  CONNECTOR_LABELS,
  CONTROL_FLOW,
  EVENT,
  FUNCTION,
  INFO,
  INFORMATION_FLOW,
  LINKED_PROCESS,
  OR,
  ORG_ASSIGNMENT,
  ORG_UNIT,
  PATH,
  XOR,
  canConnect,
  inferEdgeType,
  isConnector,
  validate
} from './rules'
import { SHAPES } from './shapes'

/**
 * The EPC language pack.
 *
 * The event-driven process chain has a small metamodel -- nine element
 * types and four connection types -- and proves exactly what the shared
 * core is meant to deliver: another language is a pack, not a rebuild.
 */

const DEFAULT_NAMES: Record<string, string> = {
  [EVENT]: 'Event occurred',
  [FUNCTION]: 'Perform function',
  [PATH]: 'Other process',
  [ORG_UNIT]: 'Department',
  [INFO]: 'Information',
  [APP]: 'Application system'
}

export const epcPack: LanguagePack = {
  id: 'epc',
  shapes: SHAPES,
  edges: {
    [CONTROL_FLOW]: { label: 'Control flow', marker: 'sequence' },
    [INFORMATION_FLOW]: { label: 'Information flow', marker: 'association', dashed: true },
    // The organisational assignment has no direction -- so no arrowhead either.
    [ORG_ASSIGNMENT]: { label: 'Organisation assignment', marker: 'none' },
    [APP_ASSIGNMENT]: { label: 'Application assignment', marker: 'none' }
  },
  defaultEdgeType: CONTROL_FLOW,
  // An EPC is read top to bottom.
  flowDirection: 'vertical',
  paletteGroups: [
    { title: 'Flow', types: [EVENT, FUNCTION, PATH] },
    { title: 'Connectors', types: [AND, OR, XOR] },
    { title: 'Assignments', types: [ORG_UNIT, INFO, APP] }
  ],
  canConnect,
  inferEdgeType,
  // EPC knows no containers and no attachment.
  isContainer: () => false,
  canAttach: () => false,
  isBackdrop: () => false,
  validate,
  renderProperties: ({ element, setAttrs, setType }) => {
    if (!('width' in element)) return null
    if (isConnector(element.type)) {
      return (
        <label className="field">
          <span className="field__label">Connector</span>
          <select
            className="field__input field__select"
            value={element.type}
            onChange={(e) => setType?.(e.target.value)}
          >
            {[AND, OR, XOR].map((t) => (
              <option key={t} value={t}>
                {CONNECTOR_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      )
    }
    if (element.type !== FUNCTION && element.type !== PATH) return null
    return (
      <label className="field">
        <span className="field__label">{element.type === PATH ? 'Leads to process' : 'Detailed in process'}</span>
        <input
          className="field__input"
          // Untrimmed, or a space typed between two words would vanish at once.
          value={String(element.attrs[LINKED_PROCESS] ?? '')}
          placeholder="Name of the linked model"
          spellCheck={false}
          onChange={(e) =>
            setAttrs(
              { [LINKED_PROCESS]: e.target.value === '' ? undefined : e.target.value },
              'Change linked process',
              `${LINKED_PROCESS}:${element.id}`
            )
          }
        />
      </label>
    )
  },
  variantsOf: () => [],
  defaultName: (type) => DEFAULT_NAMES[type] ?? ''
}
