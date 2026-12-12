/**
 * Preview drawings of the basic BPMN shapes for the tool palette.
 *
 * The geometry already follows the BPMN 2.0 specification -- thin border
 * for the start event, double for the intermediate event, thick for the end
 * event. From stage M2 on the same visual language draws on the canvas too.
 */

export type GlyphKind =
  | 'start'
  | 'intermediate'
  | 'end'
  | 'task'
  | 'gateway'
  | 'subprocess'
  | 'pool'
  | 'data'
  | 'annotation'
  | 'flow'

const PATHS: Record<GlyphKind, React.ReactNode> = {
  start: <circle cx="12" cy="12" r="8.5" strokeWidth={1.2} />,
  intermediate: (
    <>
      <circle cx="12" cy="12" r="8.5" strokeWidth={1.2} />
      <circle cx="12" cy="12" r="6.4" strokeWidth={1.2} />
    </>
  ),
  end: <circle cx="12" cy="12" r="8" strokeWidth={2.6} />,
  task: <rect x="2.5" y="6" width="19" height="12" rx="2.4" strokeWidth={1.3} />,
  gateway: <path d="M12 3l9 9-9 9-9-9z" strokeWidth={1.3} />,
  subprocess: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2.4" strokeWidth={1.3} />
      <path d="M12 10.5v5M9.5 13h5" strokeWidth={1.2} />
      <rect x="8.5" y="9.5" width="7" height="7" strokeWidth={1} />
    </>
  ),
  pool: (
    <>
      <rect x="2.5" y="5" width="19" height="14" strokeWidth={1.3} />
      <path d="M7.5 5v14" strokeWidth={1.3} />
    </>
  ),
  data: <path d="M5.5 3.5h8l5 5v12h-13z M13.5 3.5v5h5" strokeWidth={1.3} />,
  annotation: <path d="M9 4.5H5.5v15H9" strokeWidth={1.3} />,
  flow: <path d="M3 12h15m-4.5-4l4.5 4-4.5 4" strokeWidth={1.3} />
}

export function BpmnGlyph({ kind, size = 24 }: { kind: GlyphKind; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[kind]}
    </svg>
  )
}
