import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { LanguagePack, PaletteVariant } from '../language/types'
import { type Attrs, type ModelDocument, type ModelNode, emptyDocument } from '../model/types'
import { type Tool, toolsEqual } from '../state/tool'

interface PaletteProps {
  pack: LanguagePack
  doc: ModelDocument
  tool: Tool | null
  onToolChange: (tool: Tool | null) => void
}

/**
 * Palette icon.
 *
 * Draws the real shape scaled down instead of maintaining a separate icon.
 * That not only saves work -- it guarantees that the palette shows exactly
 * what lands on the canvas. It is possible because all strokes of the shapes
 * are non-scaling and therefore keep their weight even when scaled down a
 * lot.
 */
export function ShapeIcon({
  pack,
  type,
  attrs,
  size = 28
}: {
  pack: LanguagePack
  type: string
  attrs?: Attrs
  size?: number
}) {
  const shape = pack.shapes[type]
  if (!shape) return null

  if (shape.paletteRender) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
        {shape.paletteRender(size)}
      </svg>
    )
  }

  const { width, height } = shape.defaultSize
  const field = size - 5
  const scale = Math.min(field / width, field / height)
  const node: ModelNode = {
    id: `palette:${type}`,
    type,
    x: 0,
    y: 0,
    width,
    height,
    parent: null,
    attachedTo: null,
    attrs: { ...(shape.defaultAttrs ?? {}), ...(attrs ?? {}) }
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
      <g transform={`translate(${(size - width * scale) / 2} ${(size - height * scale) / 2}) scale(${scale})`}>
        {shape.render(node, emptyDocument(pack.id))}
      </g>
    </svg>
  )
}

/**
 * Variant picker.
 *
 * As a list, not a grid: with seventeen boundary event variants the labels
 * in a grid would break mid-word. One below the other every name is shown
 * in full, and all are visible at a glance.
 */
function VariantPopover({
  pack,
  type,
  anchor,
  left,
  active,
  onChoose,
  onDismiss
}: {
  pack: LanguagePack
  type: string
  anchor: DOMRect
  /** Left edge of the picker -- at the sidebar, not at the palette item. */
  left: number
  active: Attrs | null
  onChoose: (variant: PaletteVariant) => void
  onDismiss: () => void
}) {
  const variants = pack.variantsOf(type)
  const groups: [string, PaletteVariant[]][] = []
  for (const v of variants) {
    const key = v.group ?? ''
    const last = groups.at(-1)
    if (last && last[0] === key) last[1].push(v)
    else groups.push([key, [v]])
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onDismiss()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onDismiss])

  const fits = (v: PaletteVariant) =>
    active !== null && Object.entries(v.attrs).every(([k, val]) => active[k] === val)

  // Align with the palette item, but never beyond the window edge.
  // The height is not estimated but derived from the space actually left -- an
  // estimate is off sooner or later, and then the picker sits half outside.
  const PADDING = 12
  const desired = 74 + variants.length * 34 + groups.filter(([g]) => g).length * 24
  const top = Math.max(PADDING, Math.min(anchor.top - 6, window.innerHeight - PADDING - Math.min(desired, window.innerHeight - 2 * PADDING)))
  const maxHeight = window.innerHeight - top - PADDING

  /**
   * Deliberately anchored to the document body.
   *
   * The sidebar has `backdrop-filter` -- that makes it the containing block for
   * `position: fixed`, and the picker would align with it instead of the
   * window. It then stuck out at the bottom even though the calculation was
   * right.
   */
  return createPortal(
    <>
      <div className="popover__scrim" onPointerDown={onDismiss} />
      <div
        className="popover"
        style={{ left: left, top, maxHeight: maxHeight }}
        role="dialog"
        aria-label={`${pack.shapes[type]?.label ?? type} — choose variant`}
      >
        <p className="popover__title">{pack.shapes[type]?.label}</p>
        <div className="popover__list">
          {groups.map(([group, list]) => (
            <section key={group || 'none'}>
              {group && <p className="t-section popover__group">{group}</p>}
              {list.map((v) => (
                <button
                  key={v.key}
                  className="variant"
                  data-active={fits(v)}
                  onPointerDown={() => onChoose(v)}
                >
                  <ShapeIcon pack={pack} type={type} attrs={v.attrs} size={30} />
                  <span className="variant__label">{v.label}</span>
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>
    </>,
    document.body
  )
}

export function Palette({ pack, doc, tool, onToolChange }: PaletteProps) {
  const [isOpen, setIsOpen] = useState<{ type: string; anchor: DOMRect; left: number } | null>(null)

  const choose = useCallback(
    (type: string, attrs: Attrs, label: string) => {
      const fresh: Tool = { type, attrs, label }
      onToolChange(toolsEqual(tool, fresh) ? null : fresh)
      setIsOpen(null)
    },
    [onToolChange, tool]
  )

  return (
    <>
      {(pack.paletteGroupsFor?.(doc) ?? pack.paletteGroups).map((group) => (
        <section className="sidebar__section" key={group.title}>
          <h2 className="t-section sidebar__heading">{group.title}</h2>
          <div className="palette__grid">
            {group.types.map((type) => {
              const shape = pack.shapes[type]
              if (!shape) return null
              const active = tool?.type === type
              const hasVariants = pack.variantsOf(type).length > 0
              return (
                <div className="palette__slot" key={type}>
                  <button
                    className="palette__item"
                    data-active={active}
                    aria-pressed={active}
                    title={shape.label}
                    // Toggle on press: feedback must not wait for the release.
                    onPointerDown={() => choose(type, active ? (tool?.attrs ?? {}) : {}, shape.label)}
                  >
                    {/* The icon shows the chosen variant, so you see what will be created before
                       placing it. */}
                    <ShapeIcon pack={pack} type={type} attrs={active ? tool?.attrs : undefined} />
                    <span className="palette__label">{shape.shortLabel ?? shape.label}</span>
                  </button>

                  {hasVariants && (
                    <button
                      className="palette__more"
                      data-open={isOpen?.type === type}
                      aria-label={`Variants of ${shape.label}`}
                      aria-haspopup="dialog"
                      title="All variants"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        const slot = e.currentTarget.closest('.palette__slot') as HTMLElement
                        // Align vertically with the palette item, but horizontally next to the
                        // whole sidebar -- otherwise the picker covers exactly the palette one came
                        // from.
                        const bar = e.currentTarget.closest('.sidebar') as HTMLElement | null
                        const left = (bar ?? slot).getBoundingClientRect().right + 8
                        setIsOpen((v) => (v?.type === type ? null : { type, anchor: slot.getBoundingClientRect(), left }))
                      }}
                    >
                      <svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true">
                        <path
                          d="M2.5 3.4L4.5 5.4 6.5 3.4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ))}

      <div className="sidebar__section">
        <p className="t-caption palette__note">
          {tool
            ? `Place ${tool.label}: click on the canvas. With ⇧ the tool stays selected, Esc cancels.`
            : 'To connect, drag from the blue dot to the right of an element. The connection type follows from the two ends.'}
        </p>
      </div>

      {isOpen && (
        <VariantPopover
          pack={pack}
          type={isOpen.type}
          anchor={isOpen.anchor}
          left={isOpen.left}
          active={tool?.type === isOpen.type ? (tool.attrs ?? {}) : null}
          onChoose={(v) =>
            choose(isOpen.type, v.attrs, `${pack.shapes[isOpen.type]?.shortLabel ?? pack.shapes[isOpen.type]?.label} · ${v.label}`)
          }
          onDismiss={() => setIsOpen(null)}
        />
      )}
    </>
  )
}
