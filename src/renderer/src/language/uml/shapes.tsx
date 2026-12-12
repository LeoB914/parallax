import type { ReactNode } from 'react'
import type { ModelNode } from '../../model/types'
import type { ShapeDefinition } from '../types'
import { CLASS, ENUMERATION, INTERFACE, NOTE, PACKAGE, lines } from './rules'

/**
 * The shapes of the UML class diagram.
 *
 * The class box has three compartments: name, attributes, operations. Its
 * height follows from the content -- a class with half of its methods cut
 * off is useless. The properties panel adjusts it while typing.
 */

const HEAD = 26
const HEAD_WITH_STEREOTYPE = 40
const LINE_HEIGHT = 16
const PADDING = 9
const FONT = 11.5

const line = {
  fill: 'var(--shape-fill)',
  stroke: 'var(--shape-stroke)',
  vectorEffect: 'non-scaling-stroke' as const
}

/** How many characters fit into a line of this width? */
function shorten(text: string, width: number): string {
  const space = Math.max(4, Math.floor((width - 2 * PADDING) / (FONT * 0.55)))
  return text.length <= space ? text : `${text.slice(0, space - 1)}…`
}

function stereotypeOf(type: string): string | null {
  if (type === INTERFACE) return '«interface»'
  if (type === ENUMERATION) return '«enumeration»'
  return null
}

/** Height the content needs. The properties panel sets it. */
export function requiredHeight(node: ModelNode): number {
  const head = stereotypeOf(node.type) ? HEAD_WITH_STEREOTYPE : HEAD
  const attribute = lines(node, 'attributes').length
  const operations = lines(node, 'operations').length
  return head + Math.max(LINE_HEIGHT, attribute * LINE_HEIGHT + 8) + Math.max(LINE_HEIGHT, operations * LINE_HEIGHT + 8)
}

function classifier(node: ModelNode): ReactNode {
  const w = node.width
  const h = node.height
  const stereotype = stereotypeOf(node.type)
  const head = stereotype ? HEAD_WITH_STEREOTYPE : HEAD
  const attribute = lines(node, 'attributes')
  const operations = lines(node, 'operations')
  const attrHeight = Math.max(LINE_HEIGHT, attribute.length * LINE_HEIGHT + 8)
  const secondDivider = Math.min(h - LINE_HEIGHT, head + attrHeight)
  const name = typeof node.attrs['name'] === 'string' ? (node.attrs['name'] as string) : ''
  const isAbstract = node.attrs['isAbstract'] === true

  return (
    <>
      <rect x={0} y={0} width={w} height={h} strokeWidth={1.6} {...line} />
      <path d={`M0 ${head} H${w} M0 ${secondDivider} H${w}`} stroke="var(--shape-stroke)" strokeWidth={1.2} fill="none" vectorEffect="non-scaling-stroke" />

      {stereotype && (
        <text className="canvas__label" x={w / 2} y={14} textAnchor="middle" fontSize={FONT}>
          {stereotype}
        </text>
      )}
      <text
        className="canvas__label"
        x={w / 2}
        y={stereotype ? 30 : head / 2}
        textAnchor="middle"
        fontSize={FONT + 1}
        fontWeight={600}
        // Abstract classes are written in italics -- as the specification says.
        fontStyle={isAbstract ? 'italic' : undefined}
      >
        {shorten(name, w)}
      </text>

      {attribute.map((line, i) => (
        <text
          key={`a${i}`}
          className="canvas__label"
          x={PADDING}
          y={head + 12 + i * LINE_HEIGHT}
          textAnchor="start"
          fontSize={FONT}
        >
          {shorten(line, w)}
        </text>
      ))}

      {operations.map((line, i) => (
        <text
          key={`o${i}`}
          className="canvas__label"
          x={PADDING}
          y={secondDivider + 12 + i * LINE_HEIGHT}
          textAnchor="start"
          fontSize={FONT}
        >
          {shorten(line, w)}
        </text>
      ))}
    </>
  )
}

export const SHAPES: Record<string, ShapeDefinition> = {
  [CLASS]: {
    label: 'Class',
    defaultSize: { width: 190, height: 100 },
    resizable: true,
    // The box draws name, attributes and operations itself.
    labelPlacement: 'none',
    defaultAttrs: { attributes: '', operations: '' },
    render: classifier,
    paletteRender: (box) => (
      <>
        <rect x={2} y={box * 0.14} width={box - 4} height={box * 0.72} rx={1} strokeWidth={1.3} {...line} />
        <path
          d={`M2 ${box * 0.36} H${box - 2} M2 ${box * 0.6} H${box - 2}`}
          stroke="var(--shape-stroke)"
          strokeWidth={1}
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </>
    )
  },

  [INTERFACE]: {
    label: 'Interface',
    shortLabel: 'Interface',
    defaultSize: { width: 190, height: 100 },
    resizable: true,
    labelPlacement: 'none',
    defaultAttrs: { operations: '' },
    render: classifier,
    paletteRender: (box) => (
      <>
        <rect x={2} y={box * 0.14} width={box - 4} height={box * 0.72} rx={1} strokeWidth={1.3} {...line} />
        <path d={`M2 ${box * 0.46} H${box - 2}`} stroke="var(--shape-stroke)" strokeWidth={1} fill="none" vectorEffect="non-scaling-stroke" />
        <circle cx={box / 2} cy={box * 0.3} r={2.4} fill="none" stroke="var(--shape-stroke)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </>
    )
  },

  [ENUMERATION]: {
    label: 'Enumeration',
    shortLabel: 'Enum',
    defaultSize: { width: 180, height: 96 },
    resizable: true,
    labelPlacement: 'none',
    defaultAttrs: { attributes: '' },
    render: classifier,
    // Without a palette version of its own the stereotype «enumeration» would
    // sit in tiny type inside the icon -- illegible and restless.
    paletteRender: (box) => (
      <>
        <rect x={2} y={box * 0.14} width={box - 4} height={box * 0.72} rx={1} strokeWidth={1.3} {...line} />
        <path
          d={`M2 ${box * 0.44} H${box - 2}`}
          stroke="var(--shape-stroke)"
          strokeWidth={1}
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={`M${box * 0.3} ${box * 0.58} H${box * 0.7} M${box * 0.3} ${box * 0.7} H${box * 0.7}`}
          stroke="var(--shape-marker)"
          strokeWidth={1}
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </>
    )
  },

  [PACKAGE]: {
    label: 'Package',
    defaultSize: { width: 170, height: 96 },
    resizable: true,
    labelPlacement: 'inside',
    // Folder shape: narrow tab top left, the body below.
    render: (node) => (
      <>
        <path d={`M0 0 H${Math.min(70, node.width * 0.45)} V14 H0 Z`} strokeWidth={1.5} {...line} />
        <rect x={0} y={14} width={node.width} height={node.height - 14} strokeWidth={1.5} {...line} />
      </>
    )
  },

  [NOTE]: {
    label: 'Annotation',
    defaultSize: { width: 160, height: 70 },
    resizable: true,
    labelPlacement: 'inside',
    render: (node) => {
      const corner = 14
      return (
        <path
          d={`M0 0 H${node.width - corner} L${node.width} ${corner} V${node.height} H0 Z M${node.width - corner} 0 V${corner} H${node.width}`}
          strokeWidth={1.4}
          {...line}
        />
      )
    }
  }
}
