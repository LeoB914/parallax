/**
 * The five modelling languages of the app.
 *
 * `status` is deliberately honest: only what is really usable can be
 * opened. The other languages are visible as a roadmap next to them instead
 * of leading nowhere as dead menu items.
 */

export type LanguageId = 'bpmn' | 'epc' | 'petri' | 'erm' | 'uml'

export type LanguageStatus = 'building' | 'planned'

export interface Language {
  id: LanguageId
  /** Short name as shown in the tab. */
  name: string
  /** Full name for titles and tooltips. */
  fullName: string
  /** One sentence explaining what the language is used for. */
  description: string
  status: LanguageStatus
  /** Usable but not mature yet -- shown as "In progress". */
  preview: boolean
  /** Colour mark of the tab. Tells languages apart at a glance. */
  hue: string
  /** Default name of a new model. */
  defaultTitle: string
}

export const LANGUAGES: readonly Language[] = [
  {
    id: 'bpmn',
    name: 'BPMN',
    fullName: 'BPMN 2.0',
    description: 'Business processes with events, activities, gateways and pools.',
    status: 'building',
    preview: false,
    hue: '#007aff',
    defaultTitle: 'Process'
  },
  {
    id: 'epc',
    name: 'EPC',
    fullName: 'Event-driven Process Chain',
    description: 'Events and functions in alternation, linked by AND/OR/XOR.',
    status: 'building',
    preview: false,
    hue: '#ff9500',
    defaultTitle: 'Process Chain'
  },
  {
    id: 'petri',
    name: 'Petri Net',
    fullName: 'Petri Net',
    description: 'Places, transitions and tokens — formally exact and executable.',
    status: 'building',
    preview: true,
    hue: '#34c759',
    defaultTitle: 'Net'
  },
  {
    id: 'erm',
    name: 'ERM',
    fullName: 'Entity-Relationship Model',
    description: 'Data structures with entities, relationships and cardinalities.',
    status: 'building',
    preview: true,
    hue: '#af52de',
    defaultTitle: 'Data Model'
  },
  {
    id: 'uml',
    name: 'UML',
    fullName: 'UML 2.5',
    description: 'Eight diagram types for software design — class, sequence, state and more.',
    status: 'building',
    preview: true,
    hue: '#ff2d55',
    defaultTitle: 'Diagram'
  }
]

const BY_ID = new Map(LANGUAGES.map((l) => [l.id, l]))

export function getLanguage(id: LanguageId): Language {
  const found = BY_ID.get(id)
  if (!found) throw new Error(`Unknown modelling language: ${id}`)
  return found
}
