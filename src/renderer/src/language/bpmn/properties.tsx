import type { ReactNode } from 'react'
import type { ModelNode } from '../../model/types'
import type { PropertyContext } from '../types'
import {
  EVENT_DEFINITION_LABELS,
  EVENT_POSITION_LABELS,
  definitionOf,
  definitionsFor,
  eventPositionOf,
  isActivity,
  isData,
  isEvent,
  isSubProcess
} from './rules'

/**
 * The language-specific fields of the properties panel.
 *
 * This shows why the document model works with attributes instead of a flat
 * element type: "start event" plus "message" plus "non-interrupting" yields
 * one of the 63 event representations -- without needing 63 types for it.
 *
 * The choice of event definitions is restricted to what is allowed at this
 * position at all. Invalid models therefore cannot even be created through
 * a picker.
 */

function Select({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <select className="field__input field__select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function Toggle({
  label,
  checked,
  onChange,
  hint
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  hint?: string
}) {
  return (
    <label className="toggle" title={hint}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

const LOOP_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'standard', label: 'Loop' },
  { value: 'parallel', label: 'Multi-instance, parallel' },
  { value: 'sequential', label: 'Multi-instance, sequential' }
]

const CONDITION_OPTIONS = [
  { value: 'none', label: 'Normal' },
  { value: 'conditional', label: 'Conditional' },
  { value: 'default', label: 'Default flow' }
]

export function renderBpmnProperties(ctx: PropertyContext): ReactNode {
  const { element, doc, setAttrs } = ctx
  const node = 'type' in element && 'width' in element ? (element as ModelNode) : null

  // --- Edges ---
  if (!node) {
    if (element.type !== 'bpmn:SequenceFlow') return null
    const value = typeof element.attrs['conditionType'] === 'string'
      ? (element.attrs['conditionType'] as string)
      : 'none'
    return (
      <Select
        label="Flow type"
        value={value}
        options={CONDITION_OPTIONS}
        onChange={(conditionType) => setAttrs({ conditionType }, 'Change flow type')}
      />
    )
  }

  const fields: ReactNode[] = []

  // --- Events -------
  if (isEvent(node.type)) {
    const position = eventPositionOf(doc, node)
    if (position) {
      const allowed = definitionsFor(position)
      fields.push(
        <div className="field" key="stellung">
          <span className="field__label">Position</span>
          <div className="field__static field__static--small">{EVENT_POSITION_LABELS[position]}</div>
        </div>,
        <Select
          key="definition"
          label="Event type"
          value={definitionOf(node)}
          options={allowed.map((d) => ({ value: d, label: EVENT_DEFINITION_LABELS[d] }))}
          onChange={(eventDefinition) => setAttrs({ eventDefinition }, 'Change event type')}
        />
      )
    }

    // Interrupting is only a question for boundary events and in an event subprocess.
    const canInterrupt =
      node.type === 'bpmn:BoundaryEvent' ||
      (position === 'eventSubStartInterrupting' || position === 'eventSubStartNonInterrupting')
    if (canInterrupt) {
      fields.push(
        <Toggle
          key="interrupting"
          label="Interrupting"
          hint="Non-interrupting events are drawn dashed and let the activity continue."
          checked={node.attrs['isInterrupting'] !== false}
          onChange={(v) => setAttrs({ isInterrupting: v }, 'Change interrupting')}
        />
      )
    }
  }

  // --- Activities ---
  if (isActivity(node.type)) {
    fields.push(
      <Select
        key="loop"
        label="Loop type"
        value={typeof node.attrs['loop'] === 'string' ? (node.attrs['loop'] as string) : 'none'}
        options={LOOP_OPTIONS}
        onChange={(loop) => setAttrs({ loop }, 'Change loop type')}
      />,
      <Toggle
        key="compensation"
        label="Compensation activity"
        checked={node.attrs['isForCompensation'] === true}
        onChange={(v) => setAttrs({ isForCompensation: v }, 'Change compensation')}
      />
    )
  }

  if (isSubProcess(node.type)) {
    fields.push(
      <Toggle
        key="expanded"
        label="Expanded"
        hint="A collapsed subprocess carries the plus sign."
        checked={node.attrs['isExpanded'] === true}
        onChange={(v) => setAttrs({ isExpanded: v }, 'Change display')}
      />
    )
  }

  if (node.type === 'bpmn:SubProcess') {
    fields.push(
      <Toggle
        key="eventsub"
        label="Event subprocess"
        hint="Drawn with a dotted border and not entered via sequence flows."
        checked={node.attrs['triggeredByEvent'] === true}
        onChange={(v) => setAttrs({ triggeredByEvent: v }, 'Change event subprocess')}
      />
    )
  }

  // --- Gateways ---
  if (node.type === 'bpmn:EventBasedGateway') {
    fields.push(
      <Toggle
        key="instantiate"
        label="Instantiating"
        hint="Starts a new process instance; drawn with a single instead of a double circle."
        checked={node.attrs['instantiate'] === true}
        onChange={(v) => setAttrs({ instantiate: v }, 'Change instantiation')}
      />,
      <Toggle
        key="parallelgw"
        label="Parallel"
        hint="Waits for all following events instead of the first one."
        checked={node.attrs['eventGatewayType'] === 'parallel'}
        onChange={(v) =>
          setAttrs({ eventGatewayType: v ? 'parallel' : 'exclusive' }, 'Change gateway type')
        }
      />
    )
  }

  // --- Data ----
  if (isData(node.type)) {
    fields.push(
      <Toggle
        key="collection"
        label="Collection"
        hint="Several data objects of the same kind; carries three vertical bars."
        checked={node.attrs['isCollection'] === true}
        onChange={(v) => setAttrs({ isCollection: v }, 'Change collection')}
      />
    )
  }

  return fields.length > 0 ? <>{fields}</> : null
}
