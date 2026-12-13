import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LanguagePack } from '../language/types'
import {
  BELOW_LABEL_WIDTH,
  EDGE_END_INSET,
  EdgeGraphics,
  EdgeMarkers,
  LABEL_INSET,
  LABEL_SIZE,
  NodeGraphics,
  labelLayout
} from './graphics'
import { LINE_FACTOR } from '../language/text'
import type { Command } from '../model/commands'
import { makeEdge, makeNode, moveNodes } from '../model/edits'
import {
  boundsOf,
  intersects,
  labelPoint,
  rectFromPoints,
  routeOrthogonal,
  shortenEnd,
  toPath
} from '../model/geometry'
import type { Attrs, ElementId, ModelDocument, NodeId, Point, Rect } from '../model/types'
import type { Tool } from '../state/tool'
import type { TabState } from '../state/useWorkspace'
import { attachHostAt, containerAt, selectionRoots, snapToBorder } from './containment'
import { RESIZE_HANDLES, type ResizeHandle, connectPoint, handlePoint, hitTest, resizeRect } from './hittest'
import { type Viewport, gridStep, panBy, screenToWorld, snap, worldToScreen, zoomAt } from './viewport'

/** Distance in screen pixels before a click becomes a drag. */
const DRAG_THRESHOLD = 4
const MAX_WHEEL_DELTA = 40
const ZOOM_SENSITIVITY = 0.008
/** Gap of the connect handle to the right edge, in screen pixels. */
const CONNECT_OFFSET = 13

interface CanvasProps {
  tab: TabState
  pack: LanguagePack
  gridVisible: boolean
  /** Grid size in world coordinates. */
  gridSize: number
  /** Do elements snap to the grid? Alt additionally suspends it for a moment. */
  snapToGrid: boolean
  /**
   * Extra display attributes per node -- during simulation the current
   * marking. They only override the drawing, never the model; a simulation
   * run therefore leaves no change behind.
   */
  overlay?: Record<NodeId, Attrs> | undefined
  /** During simulation, clicks fire transitions instead of selecting and dragging. */
  simulating?: boolean
  onFire?: ((id: NodeId) => void) | undefined
  /** What can fire right now. */
  fireable?: ReadonlySet<NodeId> | undefined
  /** Floating controls above the canvas, e.g. the simulation bar. */
  children?: ReactNode
  /** Tool chosen from the palette that will be placed next. */
  tool: Tool | null
  onViewportChange: (updater: (vp: Viewport) => Viewport) => void
  onSizeChange: (size: { width: number; height: number }) => void
  onSelectionChange: (ids: readonly ElementId[]) => void
  onCommand: (command: Command, label: string, coalesceKey?: string) => void
  onToolConsumed: () => void
  /** Right click: the element under it is already selected. */
  onContextMenu: (info: { target: ElementId | null; world: Point }) => void
  /**
   * Request from outside (menu, F2) to edit a label.
   * `nonce` makes sure the same element triggers twice as well.
   */
  editRequest: { id: ElementId; nonce: number } | null
}

type Gesture =
  | null
  | { kind: 'pan'; pointerId: number; lastX: number; lastY: number }
  | { kind: 'marquee'; pointerId: number; start: Point; current: Point; base: readonly ElementId[] }
  | { kind: 'move'; pointerId: number; start: Point; delta: Point; ids: readonly NodeId[]; moved: boolean }
  | {
      kind: 'connect'
      pointerId: number
      source: NodeId
      current: Point
      target: NodeId | null
      /** Why the target under the pointer is not allowed. */
      reason: string | null
    }
  | {
      kind: 'resize'
      pointerId: number
      id: NodeId
      handle: ResizeHandle
      startRect: Rect
      start: Point
      rect: Rect
    }

export function Canvas({
  tab,
  pack,
  gridVisible,
  gridSize,
  snapToGrid,
  overlay,
  simulating = false,
  onFire,
  fireable,
  tool,
  onViewportChange,
  onSizeChange,
  onSelectionChange,
  onCommand,
  onToolConsumed,
  onContextMenu,
  editRequest,
  children
}: CanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [gesture, setGesture] = useState<Gesture>(null)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [hoverId, setHoverId] = useState<NodeId | null>(null)
  /** Label currently being edited directly on the canvas. */
  const [editing, setEditing] = useState<{ id: ElementId; value: string } | null>(null)

  const doc = tab.editor.doc
  const viewport = tab.viewport
  const selection = tab.selection
  const selectionSet = useMemo(() => new Set(selection), [selection])

  // --- Visible geometry -----------------------------------------------------
  // While dragging, the drawn rectangles differ from the model. Only on
  // release is a command created -- so a drag stays exactly one step in the
  // history instead of hundreds.
  const rectOf = useCallback(
    (id: NodeId): Rect => {
      const node = doc.nodes[id]
      if (!node) return { x: 0, y: 0, width: 0, height: 0 }
      if (gesture?.kind === 'move' && gesture.ids.includes(id)) {
        return { x: node.x + gesture.delta.x, y: node.y + gesture.delta.y, width: node.width, height: node.height }
      }
      if (gesture?.kind === 'resize' && gesture.id === id) return gesture.rect
      return { x: node.x, y: node.y, width: node.width, height: node.height }
    },
    [doc, gesture]
  )

  const routeOf = useCallback(
    (id: ElementId): readonly Point[] => {
      const edge = doc.edges[id]
      if (!edge) return []
      if (edge.waypoints.length > 0) return edge.waypoints
      const source = rectOf(edge.source)
      const target = rectOf(edge.target)
      // The language may decide the routing itself; otherwise orthogonal.
      return pack.routeEdge?.(doc, edge, source, target) ?? routeOrthogonal(source, target, pack.flowDirection)
    },
    [doc, pack, rectOf]
  )

  const toWorld = useCallback(
    (e: { clientX: number; clientY: number }): Point => {
      const rect = hostRef.current?.getBoundingClientRect()
      if (!rect) return { x: 0, y: 0 }
      return screenToWorld(viewport, e.clientX - rect.left, e.clientY - rect.top)
    },
    [viewport]
  )

  // Handles should look the same size regardless of zoom.
  const px = 1 / viewport.scale
  const singleSelected = selection.length === 1 ? (doc.nodes[selection[0]!] ?? null) : null
  const resizable = singleSelected ? (pack.shapes[singleSelected.type]?.resizable ?? false) : false
  const connectSource = hoverId ?? singleSelected?.id ?? null

  // --- Report size ----------------------------------------------------------
  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect
      if (box) onSizeChange({ width: box.width, height: box.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [onSizeChange])

  // --- Trackpad and mouse wheel ---------------------------------------------
  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1
      if (e.ctrlKey || e.metaKey) {
        const dy = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, e.deltaY * unit))
        onViewportChange((vp) => zoomAt(vp, Math.exp(-dy * ZOOM_SENSITIVITY), x, y))
      } else {
        onViewportChange((vp) => panBy(vp, -e.deltaX * unit, -e.deltaY * unit))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [onViewportChange])

  // --- Space bar as grab mode -----------------------------------------------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const target = e.target
      if (target instanceof HTMLElement && target.matches('input, textarea, [contenteditable]')) return
      e.preventDefault()
      setSpaceHeld(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false)
    }
    const blur = () => setSpaceHeld(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // --- Place an element from the palette ------------------------------------
  const placeAt = useCallback(
    (world: Point, reuse = false) => {
      if (!tool) return
      const shape = pack.shapes[tool.type]
      if (!shape) return
      const { width, height } = shape.defaultSize

      // Attachment takes precedence: a boundary event placed on an activity
      // belongs on its edge -- not next to it.
      const hostId = attachHostAt(doc, world, tool.type, { canAttach: pack.canAttach, rectOf })
      let position: Point
      let parent: NodeId | null = null
      let attachedTo: NodeId | null = null

      if (hostId) {
        const host = doc.nodes[hostId]!
        position = snapToBorder(rectOf(hostId), { width, height }, world)
        parent = host.parent
        attachedTo = hostId
      } else {
        parent = containerAt(doc, world, { isContainer: pack.isContainer, rectOf })
        // The centre snaps, not the corner: otherwise elements of different heights
        // on the same grid row do not line up, and their edge gets a small jog.
        position = {
          x: snap(world.x, gridSize) - width / 2,
          y: snap(world.y, gridSize) - height / 2
        }
      }

      const node = makeNode({
        type: tool.type,
        x: position.x,
        y: position.y,
        width,
        height,
        parent,
        attachedTo,
        // Order: the shape's defaults, then the chosen variant.
        attrs: { ...(shape.defaultAttrs ?? {}), ...tool.attrs, name: pack.defaultName(tool.type) }
      })

      // Pools, lanes and groups lie behind everything else.
      const index = pack.isBackdrop(tool.type) ? 0 : undefined
      onCommand({ kind: 'createNode', node, index }, `Insert ${shape.label}`)
      onSelectionChange([node.id])
      // With Shift or Option held, the tool stays selected -- whoever places five
      // tasks does not want to reach into the palette five times.
      if (!reuse) onToolConsumed()
    },
    [doc, gridSize, onCommand, onSelectionChange, onToolConsumed, pack, rectOf, tool]
  )

  // --- Pointer gestures -----------------------------------------------------
  /** What lies under this world point? Without handles -- elements only. */
  const elementAt = useCallback(
    (world: Point): ElementId | null => {
      const hit = hitTest(doc, world, {
        rectOf,
        routeOf,
        handlesOn: null,
        resizableHandles: [],
        connectOn: null,
        connectOffset: 0,
        handleRadius: 0,
        edgeTolerance: 6 * px
      })
      return hit.kind === 'node' || hit.kind === 'edge' ? hit.id : null
    },
    [doc, px, rectOf, routeOf]
  )

  /** Screen position of the label -- that is where the input field appears. */
  /**
   * Where the in-place editor sits: exactly over the label it replaces, in
   * screen coordinates and with the same font size -- the text itself becomes
   * editable instead of a second box appearing above it.
   */
  const editorBox = useCallback(
    (
      id: ElementId,
      text: string
    ): { left: number; top: number; width: number; height?: number; fontSize: number; opaque: boolean } | null => {
      const s = viewport.scale
      const node = doc.nodes[id]
      if (node) {
        const r = rectOf(id)
        const placement = pack.shapes[node.type]?.labelPlacement ?? 'inside'
        const origin = worldToScreen(viewport, r.x, r.y)
        if (placement === 'below') {
          const lineHeight = LABEL_SIZE * LINE_FACTOR
          return {
            left: origin.x + (r.width / 2 - BELOW_LABEL_WIDTH / 2) * s,
            // The first line is centred on height + size + 4, like in NodeGraphics.
            top: origin.y + (r.height + LABEL_SIZE + 4 - lineHeight / 2) * s,
            width: BELOW_LABEL_WIDTH * s,
            fontSize: LABEL_SIZE * s,
            opaque: false
          }
        }
        // Shapes that draw their own label (pools) are edited in the middle at the usual size.
        const { fontSize } = placement === 'inside' ? labelLayout('inside', text, r.width, r.height) : { fontSize: LABEL_SIZE }
        return {
          left: origin.x + LABEL_INSET.x * s,
          top: origin.y + LABEL_INSET.y * s,
          width: Math.max(1, r.width - 2 * LABEL_INSET.x) * s,
          height: Math.max(1, r.height - 2 * LABEL_INSET.y) * s,
          fontSize: fontSize * s,
          opaque: false
        }
      }
      const edge = doc.edges[id]
      const route = routeOf(id)
      if (!edge || route.length < 2) return null
      const place = labelPoint(route, pack.edgeLabelAnchor?.(edge, doc) ?? 'middle')
      const p = worldToScreen(viewport, place.x, place.y)
      const fontSize = 11 * s
      return { left: p.x - 60 * s, top: p.y - (fontSize * LINE_FACTOR) / 2, width: 120 * s, fontSize, opaque: true }
    },
    [doc, pack, rectOf, routeOf, viewport]
  )

  const beginEditing = useCallback(
    (id: ElementId) => {
      const element = doc.nodes[id] ?? doc.edges[id]
      if (!element) return
      const name = typeof element.attrs['name'] === 'string' ? (element.attrs['name'] as string) : ''
      setEditing({ id, value: name })
    },
    [doc]
  )

  const commitEditing = useCallback(
    (cancel = false) => {
      setEditing((current) => {
        if (current && !cancel) {
          onCommand(
            { kind: 'setAttrs', id: current.id, attrs: { name: current.value } },
            'Rename',
            `label:${current.id}`
          )
        }
        return null
      })
    },
    [onCommand]
  )

  // Pick up a request from outside.
  useEffect(() => {
    if (editRequest) beginEditing(editRequest.id)
    // Deliberately depends only on the nonce: the same request should take effect again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRequest?.nonce])

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const world = toWorld(e)

      // Panning the canvas takes precedence over everything else.
      if (e.button === 1 || (e.button === 0 && spaceHeld)) {
        e.preventDefault()
        capturePointer(e.currentTarget, e.pointerId)
        setGesture({ kind: 'pan', pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY })
        return
      }
      if (e.button !== 0) return

      // During simulation, firing replaces every other action on elements.
      if (simulating) {
        const hitResult = elementAt(world)
        if (hitResult && fireable?.has(hitResult)) onFire?.(hitResult)
        return
      }

      if (tool) {
        placeAt(world, e.shiftKey || e.altKey)
        return
      }

      capturePointer(e.currentTarget, e.pointerId)
      const hit = hitTest(doc, world, {
        rectOf,
        routeOf,
        handlesOn: resizable ? singleSelected!.id : null,
        resizableHandles: RESIZE_HANDLES,
        connectOn: connectSource,
        connectOffset: CONNECT_OFFSET * px,
        handleRadius: 6 * px,
        edgeTolerance: 6 * px
      })

      const additive = e.shiftKey || e.metaKey

      switch (hit.kind) {
        case 'resize': {
          setGesture({
            kind: 'resize',
            pointerId: e.pointerId,
            id: hit.id,
            handle: hit.handle,
            startRect: rectOf(hit.id),
            start: world,
            rect: rectOf(hit.id)
          })
          return
        }
        case 'connect': {
          setGesture({
            kind: 'connect',
            pointerId: e.pointerId,
            source: hit.id,
            current: world,
            target: null,
            reason: null
          })
          return
        }
        case 'node': {
          let next: readonly ElementId[] = selection
          if (additive) {
            next = selectionSet.has(hit.id) ? selection.filter((id) => id !== hit.id) : [...selection, hit.id]
            onSelectionChange(next)
            return
          }
          // An existing multi-selection stays in place so it can be dragged as a
          // whole.
          if (!selectionSet.has(hit.id)) {
            next = [hit.id]
            onSelectionChange(next)
          }
          const ids = moveTargets(doc, next.filter((id) => doc.nodes[id]))
          setGesture({ kind: 'move', pointerId: e.pointerId, start: world, delta: { x: 0, y: 0 }, ids, moved: false })
          return
        }
        case 'edge': {
          onSelectionChange(additive ? [...selection, hit.id] : [hit.id])
          return
        }
        case 'empty': {
          setGesture({
            kind: 'marquee',
            pointerId: e.pointerId,
            start: world,
            current: world,
            base: additive ? selection : []
          })
          if (!additive) onSelectionChange([])
        }
      }
    },
    [
      connectSource,
      doc,
      elementAt,
      fireable,
      onFire,
      simulating,
      onSelectionChange,
      placeAt,
      px,
      rectOf,
      resizable,
      routeOf,
      selection,
      selectionSet,
      singleSelected,
      spaceHeld,
      tool,
      toWorld
    ]
  )

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const world = toWorld(e)

      if (!gesture) {
        // Only look at what the pointer is over while the hand is at rest.
        const hit = hitTest(doc, world, {
          rectOf,
          routeOf,
          handlesOn: null,
          resizableHandles: [],
          connectOn: null,
          connectOffset: 0,
          handleRadius: 0,
          edgeTolerance: 6 * px
        })
        setHoverId(hit.kind === 'node' ? hit.id : null)
        return
      }
      if (gesture.pointerId !== e.pointerId) return

      switch (gesture.kind) {
        case 'pan': {
          const dx = e.clientX - gesture.lastX
          const dy = e.clientY - gesture.lastY
          setGesture({ ...gesture, lastX: e.clientX, lastY: e.clientY })
          onViewportChange((vp) => panBy(vp, dx, dy))
          return
        }
        case 'marquee': {
          setGesture({ ...gesture, current: world })
          return
        }
        case 'move': {
          const raw = { x: world.x - gesture.start.x, y: world.y - gesture.start.y }
          const movedFar =
            gesture.moved || Math.hypot(raw.x, raw.y) * viewport.scale > DRAG_THRESHOLD
          if (!movedFar) return
          const anchor = doc.nodes[gesture.ids[0]!]
          let delta = raw

          // A boundary event dragged on its own slides along its host's edge -- it
          // cannot leave the activity at all.
          const host = anchor?.attachedTo ? doc.nodes[anchor.attachedTo] : undefined
          if (anchor && host && gesture.ids.length === 1) {
            const target = snapToBorder(
              { x: host.x, y: host.y, width: host.width, height: host.height },
              { width: anchor.width, height: anchor.height },
              world
            )
            delta = { x: target.x - anchor.x, y: target.y - anchor.y }
          } else if (snapToGrid && !e.altKey && anchor) {
            // Snap to the grid, relative to the centre of the element grabbed first
            // (same reason as when placing). Alt suspends snapping.
            const mid = { x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2 }
            delta = {
              x: snap(mid.x + raw.x, gridSize) - mid.x,
              y: snap(mid.y + raw.y, gridSize) - mid.y
            }
          }

          setGesture({ ...gesture, delta, moved: true })
          return
        }
        case 'connect': {
          const hit = hitTest(doc, world, {
            rectOf,
            routeOf,
            handlesOn: null,
            resizableHandles: [],
            connectOn: null,
            connectOffset: 0,
            handleRadius: 0,
            edgeTolerance: -1
          })
          // Check during the gesture, not only on release: the user should see why a
          // target is not an option.
          let target: NodeId | null = null
          let reason: string | null = null
          // Onto itself as well: whether an edge may lead back to its source is up to
          // the language -- a reflexive association in UML and a self-call in the
          // sequence diagram are exactly the cases where it may.
          if (hit.kind === 'node') {
            const verdict = checkConnect(pack, doc, gesture.source, hit.id)
            if (verdict.ok) target = hit.id
            else reason = verdict.reason ?? null
          }
          setGesture({ ...gesture, current: world, target, reason })
          return
        }
        case 'resize': {
          const dx = world.x - gesture.start.x
          const dy = world.y - gesture.start.y
          const raw = resizeRect(gesture.startRect, gesture.handle, dx, dy)
          const rect =
            !snapToGrid || e.altKey
              ? raw
              : {
                  x: snap(raw.x, gridSize),
                  y: snap(raw.y, gridSize),
                  width: Math.max(gridSize, snap(raw.width, gridSize)),
                  height: Math.max(gridSize, snap(raw.height, gridSize))
                }
          setGesture({ ...gesture, rect })
        }
      }
    },
    [doc, gesture, gridSize, onViewportChange, pack, px, rectOf, routeOf, snapToGrid, toWorld, viewport.scale]
  )

  const endGesture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!gesture || gesture.pointerId !== e.pointerId) return
      releasePointer(e.currentTarget, e.pointerId)

      switch (gesture.kind) {
        case 'marquee': {
          const frame = rectFromPoints(gesture.start, gesture.current)
          const inside = doc.nodeOrder.filter((id) => intersects(frame, rectOf(id)))
          const merged = [...new Set([...gesture.base, ...inside])]
          onSelectionChange(merged)
          break
        }
        case 'move': {
          if (gesture.moved && (gesture.delta.x !== 0 || gesture.delta.y !== 0)) {
            const commands: Command[] = [
              { kind: 'moveNodes', ids: gesture.ids, dx: gesture.delta.x, dy: gesture.delta.y }
            ]

            // Re-parent after moving: whatever was dragged into a pool belongs in it.
            // Without this step pool semantics would be mere looks.
            const movedIds = new Set(gesture.ids)
            for (const id of selectionRoots(doc, gesture.ids)) {
              const node = doc.nodes[id]
              // Attached elements follow their host, not the canvas.
              if (!node || node.attachedTo) continue
              const r = rectOf(id)
              const mid = { x: r.x + r.width / 2, y: r.y + r.height / 2 }
              const parent = containerAt(doc, mid, {
                isContainer: pack.isContainer,
                rectOf,
                exclude: movedIds
              })
              if (parent !== node.parent) commands.push({ kind: 'setParent', id, parent })
            }

            const label = gesture.ids.length > 1 ? 'Move elements' : 'Move element'
            onCommand(commands.length > 1 ? { kind: 'batch', commands } : commands[0]!, label)
          }
          break
        }
        case 'connect': {
          const source = gesture.target ? doc.nodes[gesture.source] : undefined
          const target = gesture.target ? doc.nodes[gesture.target] : undefined
          if (source && target) {
            // The connection type follows from both ends -- a message flow between
            // pools needs no tool of its own.
            const type = pack.inferEdgeType(doc, source, target)
            // The release position can matter for the edge -- in the sequence diagram
            // it sets the height of the message.
            const edge = makeEdge(type, source.id, target.id, [], pack.onConnect?.(doc, source, target, gesture.current) ?? {})
            onCommand({ kind: 'createEdge', edge }, pack.edges[type]?.label ?? 'Connect')
            onSelectionChange([edge.id])
          }
          break
        }
        case 'resize': {
          const r = gesture.rect
          const s = gesture.startRect
          if (r.x !== s.x || r.y !== s.y || r.width !== s.width || r.height !== s.height) {
            onCommand({ kind: 'resizeNode', id: gesture.id, rect: r }, 'Resize')
          }
          break
        }
      }
      setGesture(null)
    },
    [doc, gesture, onCommand, onSelectionChange, pack, rectOf]
  )

  // --- Grid -----------------------------------------------------------------
  const step = gridStep(viewport.scale, gridSize) * viewport.scale
  const offsetX = ((viewport.x % step) + step) % step
  const offsetY = ((viewport.y % step) + step) % step

  // Pools, lanes and groups are background: they have a filled area and would
  // otherwise cover the edges. Drawing order is therefore: background, edges,
  // everything else.
  const [backdrops, foreground] = useMemo(() => {
    const back: NodeId[] = []
    const front: NodeId[] = []
    for (const id of doc.nodeOrder) {
      const node = doc.nodes[id]
      if (node && pack.isBackdrop(node.type)) back.push(id)
      else front.push(id)
    }
    return [back, front]
  }, [doc, pack])

  const selectionBounds =
    selection.length > 1
      ? boundsOf(selection.filter((id) => doc.nodes[id]).map((id) => rectOf(id)))
      : null

  const cursor = gesture?.kind === 'pan' ? 'grabbing' : spaceHeld ? 'grab' : tool ? 'crosshair' : undefined

  return (
    <div
      ref={hostRef}
      className="canvas"
      data-cursor={cursor}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onDoubleClick={(e) => {
        const world = toWorld(e)
        const id = elementAt(world)
        if (id) {
          onSelectionChange([id])
          beginEditing(id)
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        const world = toWorld(e)
        const id = elementAt(world)
        // As usual everywhere: a right click selects what it points at -- unless the
        // element is already part of the selection.
        if (id && !selectionSet.has(id)) onSelectionChange([id])
        if (!id) onSelectionChange([])
        onContextMenu({ target: id, world })
      }}
      onPointerLeave={() => !gesture && setHoverId(null)}
    >
      <svg className="canvas__svg">
        <defs>
          <pattern
            id="canvas-grid"
            patternUnits="userSpaceOnUse"
            width={step}
            height={step}
            x={offsetX - step / 2}
            y={offsetY - step / 2}
          >
            <circle cx={step / 2} cy={step / 2} r={1} fill="var(--grid-dot)" />
          </pattern>
          <EdgeMarkers />
        </defs>

        {gridVisible && <rect width="100%" height="100%" fill="url(#canvas-grid)" />}

        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
          {/* Edges always lie beneath the nodes. */}
          {/* Background first: pools and lanes lie beneath the edges. */}
          {backdrops.map((id) => {
            const node = doc.nodes[id]
            if (!node) return null
            const r = rectOf(id)
            return (
              <NodeGraphics
                key={id}
                node={node}
                doc={doc}
                overlay={overlay?.[id]}
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                pack={pack}
                selected={selectionSet.has(id)}
                px={px}
                hideLabel={editing?.id === id}
              />
            )
          })}

          {/* Path and rectangle are computed here and passed on as plain values.
             Only then can the child components tell that nothing changed and skip
             re-rendering -- otherwise the whole model moves through React while
             dragging. */}
          {doc.edgeOrder.map((id) => {
            const edge = doc.edges[id]
            if (!edge) return null
            const route = routeOf(id)
            if (route.length < 2) return null
            const def = pack.edges[edge.type]
            const a = route[0]!
            const b = route[1]!
            const condition = typeof edge.attrs['conditionType'] === 'string'
              ? (edge.attrs['conditionType'] as string)
              : 'none'
            const labelText =
              pack.edgeLabel?.(edge, doc) ??
              (typeof edge.attrs['name'] === 'string' ? (edge.attrs['name'] as string) : '')
            // Where the label sits is up to the language: in an ERM the cardinality
            // belongs at the entity end, not in the middle.
            const place = labelPoint(route, pack.edgeLabelAnchor?.(edge, doc) ?? 'middle')
            const tokens = pack.edgeMarkers?.(edge, doc) ?? {}
            const ends = pack.edgeEndLabels?.(edge, doc) ?? {}
            const last = route.at(-1)!
            const secondLast = route.at(-2) ?? route[0]!
            return (
              <EdgeGraphics
                key={id}
                d={toPath(shortenEnd(route, EDGE_END_INSET * px))}
                dashed={def?.dashed ?? false}
                dotted={def?.dotted ?? false}
                marker={tokens.end ?? def?.marker ?? 'sequence'}
                startMarker={tokens.start ?? def?.startMarker}
                label={editing?.id === id ? undefined : labelText || undefined}
                labelX={place.x}
                labelY={place.y}
                startLabel={ends.start}
                endLabel={ends.end}
                endX={last.x}
                endY={last.y}
                endDirX={last.x - secondLast.x}
                endDirY={last.y - secondLast.y}
                condition={condition}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                selected={selectionSet.has(id)}
                px={px}
              />
            )
          })}

          {foreground.map((id) => {
            const node = doc.nodes[id]
            if (!node) return null
            const r = rectOf(id)
            return (
              <NodeGraphics
                key={id}
                node={node}
                doc={doc}
                overlay={overlay?.[id]}
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                pack={pack}
                selected={selectionSet.has(id)}
                px={px}
                hideLabel={editing?.id === id}
              />
            )
          })}

          {/* Frame around a multi-selection */}
          {selectionBounds && (
            <rect
              className="canvas__multi-bounds"
              x={selectionBounds.x - 6 * px}
              y={selectionBounds.y - 6 * px}
              width={selectionBounds.width + 12 * px}
              height={selectionBounds.height + 12 * px}
              strokeDasharray={`${4 * px} ${3 * px}`}
            />
          )}

          {/* Resize handles */}
          {resizable && singleSelected && gesture?.kind !== 'marquee' &&
            RESIZE_HANDLES.map((handle) => {
              const p = handlePoint(rectOf(singleSelected.id), handle)
              return (
                <rect
                  key={handle}
                  className="canvas__handle"
                  x={p.x - 3.5 * px}
                  y={p.y - 3.5 * px}
                  width={7 * px}
                  height={7 * px}
                  strokeWidth={1.5 * px}
                />
              )
            })}

          {/* Grab point for connecting */}
          {connectSource && !gesture && doc.nodes[connectSource] && (
            <ConnectHandle rect={rectOf(connectSource)} px={px} />
          )}

          {/* Preview of the connection being drawn */}
          {gesture?.kind === 'connect' && (
            <>
              <ConnectPreview
                from={connectPoint(rectOf(gesture.source), CONNECT_OFFSET * px)}
                to={gesture.target ? centreOf(rectOf(gesture.target)) : gesture.current}
                valid={gesture.target !== null}
                px={px}
              />
              {gesture.reason && <RejectionHint at={gesture.current} text={gesture.reason} px={px} />}
            </>
          )}

          {/* Selection marquee */}
          {gesture?.kind === 'marquee' && (
            <rect className="canvas__marquee" {...rectFromPoints(gesture.start, gesture.current)} strokeWidth={px} />
          )}
        </g>
      </svg>

      {editing &&
        (() => {
          const box = editorBox(editing.id, editing.value)
          if (!box) return null
          return (
            <div
              className="canvas__editor-box"
              style={{
                left: box.left,
                top: box.top,
                width: box.width,
                height: box.height,
                alignItems: box.height === undefined ? 'flex-start' : 'center'
              }}
            >
              <textarea
                className={box.opaque ? 'canvas__editor canvas__editor--opaque' : 'canvas__editor'}
                style={{ fontSize: box.fontSize }}
                value={editing.value}
                autoFocus
                spellCheck={false}
                // Select the whole text: double-click to rename should replace the old name,
                // not add to it. A click into the text places the cursor instead.
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setEditing({ id: editing.id, value: e.target.value })}
                onBlur={() => commitEditing()}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    commitEditing(true)
                  } else if (e.key === 'Enter' && !e.shiftKey) {
                    // Shift+Enter inserts a line break.
                    e.preventDefault()
                    commitEditing()
                  }
                }}
              />
            </div>
          )
        })()}

      {children}

      {doc.nodeOrder.length === 0 && !tool && (
        <div className="canvas__placeholder">
          <div className="canvas__placeholder-card">
            <p className="t-heading">Empty model</p>
            <p className="t-caption">
              Choose an element in the palette and click on the canvas. To connect, drag from the blue
              dot to the right of an element.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

// --- Helpers ---------------------------------------------------------------

/**
 * Capture the pointer so a drag continues when the pointer leaves the
 * canvas. Fails for pointers that have already ended -- that is not an
 * error but the normal state at the end of a gesture.
 */
function capturePointer(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId)
  } catch {
    /* Pointer no longer active -- the gesture works without capture too. */
  }
}

function releasePointer(el: Element, pointerId: number): void {
  try {
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)
  } catch {
    /* see above */
  }
}

function centreOf(r: Rect): Point {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
}

function checkConnect(
  pack: LanguagePack,
  doc: ModelDocument,
  sourceId: NodeId,
  targetId: NodeId
): { ok: boolean; reason?: string } {
  const source = doc.nodes[sourceId]
  const target = doc.nodes[targetId]
  if (!source || !target) return { ok: false }
  return pack.canConnect(doc, source, target, pack.inferEdgeType(doc, source, target))
}

/** When dragging, children and boundary events have to come along. */
function moveTargets(doc: ModelDocument, ids: readonly ElementId[]): NodeId[] {
  const command = moveNodes(doc, ids as NodeId[], 0, 0)
  return command.kind === 'moveNodes' ? [...command.ids] : []
}

/** Connect handle, visibly set apart from the element's border. */
function ConnectHandle({ rect, px }: { rect: Rect; px: number }) {
  const p = connectPoint(rect, CONNECT_OFFSET * px)
  return (
    <g className="canvas__connect">
      {/* Short bridge to the element: makes the association unambiguous. */}
      <path d={`M${rect.x + rect.width} ${p.y} L${p.x - 4 * px} ${p.y}`} strokeWidth={1.2 * px} />
      <circle cx={p.x} cy={p.y} r={4.5 * px} strokeWidth={1.5 * px} />
    </g>
  )
}

/**
 * Says during the drag why the target is not an option.
 * Feedback during the gesture, not only afterwards -- otherwise it looks as
 * if nothing happened.
 */
function RejectionHint({ at, text, px }: { at: Point; text: string; px: number }) {
  // SVG does not measure text by itself; the width is estimated.
  const width = (text.length * 5.7 + 16) * px
  return (
    <g transform={`translate(${at.x + 14 * px} ${at.y + 12 * px})`} className="canvas__reject">
      <rect x={0} y={0} width={width} height={22 * px} rx={5 * px} />
      <text x={8 * px} y={11 * px} fontSize={11 * px} dominantBaseline="middle">
        {text}
      </text>
    </g>
  )
}

function ConnectPreview({ from, to, valid, px }: { from: Point; to: Point; valid: boolean; px: number }) {
  return (
    <g className="canvas__connect-preview" data-valid={valid}>
      <path d={`M${from.x} ${from.y} L${to.x} ${to.y}`} strokeWidth={1.5 * px} strokeDasharray={`${5 * px} ${4 * px}`} />
      <circle cx={to.x} cy={to.y} r={valid ? 5 * px : 3 * px} strokeWidth={1.5 * px} />
    </g>
  )
}
