import type { LanguagePack } from '../types'
import {
  AND,
  CONTROL_FLOW,
  EVENT,
  FUNCTION,
  INFO,
  INFORMATION_FLOW,
  OR,
  ORG_ASSIGNMENT,
  ORG_UNIT,
  PATH,
  XOR,
  canConnect,
  inferEdgeType,
  validate
} from './rules'
import { SHAPES } from './shapes'

/**
 * The EPC language pack.
 *
 * The event-driven process chain has a small metamodel -- eight element
 * types and three connection types -- and proves exactly what the shared
 * core is meant to deliver: another language is a pack, not a rebuild.
 */

const DEFAULT_NAMES: Record<string, string> = {
  [EVENT]: 'Event occurred',
  [FUNCTION]: 'Perform function',
  [PATH]: 'Other process',
  [ORG_UNIT]: 'Department',
  [INFO]: 'Information'
}

export const epcPack: LanguagePack = {
  id: 'epc',
  shapes: SHAPES,
  edges: {
    [CONTROL_FLOW]: { label: 'Control flow', marker: 'sequence' },
    [INFORMATION_FLOW]: { label: 'Information flow', marker: 'association', dashed: true },
    // The organisational assignment has no direction -- so no arrowhead either.
    [ORG_ASSIGNMENT]: { label: 'Organisation assignment', marker: 'none' }
  },
  defaultEdgeType: CONTROL_FLOW,
  // An EPC is read top to bottom.
  flowDirection: 'vertical',
  paletteGroups: [
    { title: 'Flow', types: [EVENT, FUNCTION, PATH] },
    { title: 'Connectors', types: [AND, OR, XOR] },
    { title: 'Assignments', types: [ORG_UNIT, INFO] }
  ],
  canConnect,
  inferEdgeType,
  // EPC knows no containers and no attachment.
  isContainer: () => false,
  canAttach: () => false,
  isBackdrop: () => false,
  validate,
  renderProperties: () => null,
  variantsOf: () => [],
  defaultName: (type) => DEFAULT_NAMES[type] ?? ''
}
