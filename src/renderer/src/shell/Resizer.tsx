import { useCallback, useRef, useState } from 'react'

/**
 * Handle for widening and narrowing a sidebar.
 *
 * The width follows the pointer 1:1 and is only saved on release -- writing
 * every movement to the settings file while dragging would be wasteful.
 */
export function Resizer({
  width,
  min,
  max,
  reset,
  /** 'left' = handle sits on the right of the bar, dragging right widens it. */
  side,
  onPreview,
  onCommit,
  label
}: {
  width: number
  min: number
  max: number
  reset: number
  side: 'left' | 'right'
  onPreview: (width: number) => void
  onCommit: (width: number) => void
  label: string
}) {
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null)
  const [active, setActive] = useState(false)

  const clamp = useCallback((w: number) => Math.min(max, Math.max(min, Math.round(w))), [max, min])

  return (
    <div
      className="resizer"
      data-side={side}
      data-active={active}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Drag to change the width · double-click resets"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        // Fails for pointers that are no longer active; dragging works without
        // capture too, just no longer outside the handle.
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* continue without capture */
        }
        drag.current = { pointerId: e.pointerId, startX: e.clientX, startWidth: width }
        setActive(true)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.pointerId !== e.pointerId) return
        const delta = side === 'left' ? e.clientX - d.startX : d.startX - e.clientX
        onPreview(clamp(d.startWidth + delta))
      }}
      onPointerUp={(e) => {
        const d = drag.current
        if (!d || d.pointerId !== e.pointerId) return
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        } catch {
          /* siehe oben */
        }
        drag.current = null
        setActive(false)
        onCommit(width)
      }}
      onDoubleClick={() => {
        onPreview(reset)
        onCommit(reset)
      }}
      // Usable without a mouse as well.
      onKeyDown={(e) => {
        const step = e.shiftKey ? 32 : 8
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          const direction = e.key === 'ArrowRight' ? 1 : -1
          const fresh = clamp(width + direction * step * (side === 'left' ? 1 : -1))
          onPreview(fresh)
          onCommit(fresh)
        }
      }}
    />
  )
}
