import { useEffect, useRef, useState } from 'react'
import { TransformWrapper, TransformComponent, type ReactZoomPanPinchContentRef } from 'react-zoom-pan-pinch'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useAppStore } from '../store/appStore'
import { useLinear } from '../hooks/useLinear'
import { Bucket } from './Bucket'
import { IssueCard } from './IssueCard'
import { ContextMenu } from './ContextMenu'
import { NewBucketButton } from './NewBucketButton'
import { MAX_SCALE, MIN_SCALE, wheelZoomFactor, zoomAt } from './canvasZoom'
import type { BucketPosition, LinearIssue } from '../../../preload/index.d'

const BUCKET_WIDTH = 580
const BUCKET_HEIGHT = 380
const BUCKET_GAP = 32
const PAN_STEP = 80
const KEY_ZOOM_FACTOR = 1.2
const KBD = 'bg-gray-700 border border-gray-600 rounded px-1 py-0.5 text-gray-400'

function getDefaultPositions(labelIds: string[]): Record<string, BucketPosition> {
  const cols = Math.min(3, labelIds.length + 2)
  const ids = ['unlabeled', ...labelIds, 'draft']
  const positions: Record<string, BucketPosition> = {}
  ids.forEach((id, i) => {
    positions[id] = {
      x: (i % cols) * (BUCKET_WIDTH + BUCKET_GAP),
      y: Math.floor(i / cols) * (BUCKET_HEIGHT + BUCKET_GAP),
    }
  })
  return positions
}

// Zooms by `factor` around a point in canvas-container screen pixels
function applyZoom(ctl: ReactZoomPanPinchContentRef | null, factor: number, pointX: number, pointY: number): void {
  if (!ctl) return
  const { positionX, positionY, scale } = ctl.instance.state
  const next = zoomAt({ x: positionX, y: positionY, scale }, factor, pointX, pointY)
  ctl.setTransform(next.x, next.y, next.scale, 0)
}

const SNAP_GAP = 12

// Prevent actual visual overlap using real per-bucket heights (ResizeObserver) and widths (position data).
function preventOverlap(
  positions: Record<string, BucketPosition>,
  movedId: string,
  heights: Record<string, number>
): Record<string, BucketPosition> {
  const result = { ...positions }
  let { x, y } = result[movedId]
  const movedW = result[movedId].width ?? BUCKET_WIDTH
  const movedH = heights[movedId] ?? BUCKET_HEIGHT

  for (let iter = 0; iter < 8; iter++) {
    let clean = true
    for (const [id, other] of Object.entries(result)) {
      if (id === movedId) continue
      const otherW = other.width ?? BUCKET_WIDTH
      const otherH = heights[id] ?? BUCKET_HEIGHT
      const ox = x < other.x + otherW && x + movedW > other.x
      const oy = y < other.y + otherH && y + movedH > other.y
      if (ox && oy) {
        clean = false
        const pushRight = other.x + otherW + SNAP_GAP - x
        const pushLeft  = x + movedW + SNAP_GAP - other.x
        const pushDown  = other.y + otherH + SNAP_GAP - y
        const pushUp    = y + movedH + SNAP_GAP - other.y
        const min = Math.min(pushRight, pushLeft, pushDown, pushUp)
        if (min === pushRight)     x = other.x + otherW + SNAP_GAP
        else if (min === pushLeft) x = other.x - movedW - SNAP_GAP
        else if (min === pushDown) y = other.y + otherH + SNAP_GAP
        else                       y = other.y - movedH - SNAP_GAP
      }
    }
    if (clean) break
  }

  result[movedId] = { ...result[movedId], x, y }
  return result
}

interface ActiveDrag {
  issue: LinearIssue
  sourceLabelId: string | null
  draftId?: string
}

interface ContextMenuState {
  x: number
  y: number
  issue: LinearIssue
  bucketLabelId: string | null
  draftId?: string
}

export function BucketCanvas() {
  const { selectedTeam, labels, addDraftCard, removeDraftCard, lastRefreshTime, filters } = useAppStore()
  const { moveToLabel, addLabel, removeLabel, setDragging, refresh } = useLinear()
  const transformRef = useRef<ReactZoomPanPinchContentRef>(null)
  const [scale, setScale] = useState(1)
  const [positions, setPositions] = useState<Record<string, BucketPosition>>({})
  const positionsRef = useRef(positions)
  positionsRef.current = positions

  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const heightsRef = useRef<Record<string, number>>({})

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  )

  // Auto-refresh every 90s; resets after every refresh (manual or auto); pauses when window hidden
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState !== 'hidden') refresh()
    }, 90_000)
    return () => clearInterval(id)
  }, [refresh, lastRefreshTime])

  const containerRef = useRef<HTMLDivElement>(null)

  // Wheel zoom — handled here instead of by react-zoom-pan-pinch, whose step scales
  // linearly with deltaY and jumps from 10% to 200% on a single Windows wheel notch.
  // Bucket card lists stop propagation so they still scroll normally.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    function onWheel(e: WheelEvent): void {
      e.preventDefault()
      const rect = el!.getBoundingClientRect()
      applyZoom(transformRef.current, wheelZoomFactor(e.deltaY, e.deltaMode), e.clientX - rect.left, e.clientY - rect.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Keyboard navigation: arrows pan (Shift for bigger steps), +/- zoom, 0 resets
  useEffect(() => {
    if (contextMenu) return
    function onKeyDown(e: KeyboardEvent): void {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      const ctl = transformRef.current
      const el = containerRef.current
      if (!ctl || !el) return

      const step = e.shiftKey ? PAN_STEP * 4 : PAN_STEP
      const pan: Record<string, [number, number]> = {
        ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [step, 0], ArrowRight: [-step, 0],
      }
      const centerX = el.clientWidth / 2
      const centerY = el.clientHeight / 2

      if (e.key in pan) {
        const { positionX, positionY, scale: s } = ctl.instance.state
        ctl.setTransform(positionX + pan[e.key][0], positionY + pan[e.key][1], s, 0)
      } else if (e.key === '+' || e.key === '=') {
        applyZoom(ctl, KEY_ZOOM_FACTOR, centerX, centerY)
      } else if (e.key === '-' || e.key === '_') {
        applyZoom(ctl, 1 / KEY_ZOOM_FACTOR, centerX, centerY)
      } else if (e.key === '0') {
        ctl.resetTransform()
      } else {
        return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [contextMenu])

  // Load persisted positions when team changes
  useEffect(() => {
    if (!selectedTeam) return
    async function load() {
      const stored = await window.linear.getBucketPositions(selectedTeam!.id)
      const labelIds = labels.map((l) => l.id)
      const defaults = getDefaultPositions(labelIds)
      let merged = { ...defaults, ...stored }
      // Buckets new since the layout was saved (e.g. a just-created label) get a
      // grid slot that may sit under a moved bucket — nudge them clear and save.
      const added = Object.keys(stored).length > 0 ? labelIds.filter((id) => !(id in stored)) : []
      for (const id of added) merged = preventOverlap(merged, id, heightsRef.current)
      setPositions(merged)
      if (added.length > 0) window.linear.setBucketPositions(selectedTeam!.id, merged)
    }
    load()
  }, [selectedTeam?.id, labels])

  function save(newPositions: Record<string, BucketPosition>) {
    if (!selectedTeam) return
    window.linear.setBucketPositions(selectedTeam.id, newPositions)
  }

  function handlePositionChange(bucketId: string, pos: BucketPosition) {
    setPositions({ ...positionsRef.current, [bucketId]: pos })
  }

  function handlePositionCommit(bucketId: string, pos: BucketPosition) {
    const withNew = { ...positionsRef.current, [bucketId]: pos }
    const resolved = preventOverlap(withNew, bucketId, heightsRef.current)
    setPositions(resolved)
    save(resolved)
  }

  function handleResetLayout() {
    const labelIds = labels.map((l) => l.id)
    const defaults = getDefaultPositions(labelIds)
    setPositions(defaults)
    save(defaults)
    transformRef.current?.resetTransform()
  }

  function handleOpenContextMenu(e: React.MouseEvent, issue: LinearIssue, bucketLabelId: string | null, draftId?: string) {
    e.preventDefault()
    e.stopPropagation()
    setContextMenu({ x: e.clientX, y: e.clientY, issue, bucketLabelId, draftId })
  }

  function handleDragStart(e: DragStartEvent) {
    setContextMenu(null)
    const { issue, sourceLabelId, draftId } = e.active.data.current as ActiveDrag
    setActiveDrag({ issue, sourceLabelId, draftId })
    setDragging(true)
  }

  function handleDragEnd(e: DragEndEvent) {
    const drag = activeDrag
    setActiveDrag(null)
    setDragging(false)

    if (!drag || !e.over) return

    const overId = e.over.id.toString()
    if (!overId.startsWith('bucket-')) return
    const bucketKey = overId.slice('bucket-'.length)
    if (bucketKey === 'unlabeled' || bucketKey === 'draft') return

    const targetLabel = labels.find((l) => l.id === bucketKey)
    if (!targetLabel) return

    if (drag.sourceLabelId === 'draft') {
      // Draft card drop: add label to source issue + consume the specific draft
      addLabel(drag.issue, targetLabel)
      if (drag.draftId) removeDraftCard(drag.draftId)
      return
    }

    if (bucketKey === drag.sourceLabelId) return
    moveToLabel(drag.issue, targetLabel, drag.sourceLabelId)
  }

  const hiddenLabels = new Set(filters.hiddenLabelIds)
  const allBuckets = [
    { id: 'unlabeled', label: undefined },
    ...labels.filter((l) => !hiddenLabels.has(l.id)).map((l) => ({ id: l.id, label: l })),
    { id: 'draft', label: undefined },
  ]

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div ref={containerRef} className="relative w-full h-full bg-gray-950 overflow-hidden">
        {/* Subtle grid background */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `radial-gradient(circle, #ffffff08 1px, transparent 1px)`,
            backgroundSize: '32px 32px',
          }}
        />

        <TransformWrapper
          ref={transformRef}
          limitToBounds={false}
          minScale={MIN_SCALE}
          maxScale={MAX_SCALE}
          initialScale={1}
          panning={{ activationKeys: [' '], velocityDisabled: false }}
          wheel={{ disabled: true }}
          onTransform={(_, state) => setScale(state.scale)}
        >
          <TransformComponent
            wrapperStyle={{ width: '100%', height: '100%' }}
            contentStyle={{ position: 'relative' }}
          >
            <div style={{ width: 1, height: 1, position: 'relative' }}>
              {allBuckets.map(({ id, label }) => {
                const pos = positions[id] ?? { x: 0, y: 0 }
                return (
                  <Bucket
                    key={id}
                    labelId={id === 'unlabeled' ? null : id}
                    label={label}
                    position={pos}
                    onPositionChange={(p) => handlePositionChange(id, p)}
                    onPositionCommit={(p) => handlePositionCommit(id, p)}
                    onHeightChange={(h) => { heightsRef.current[id] = h }}
                    onContextMenu={handleOpenContextMenu}
                  />
                )
              })}
            </div>
          </TransformComponent>
        </TransformWrapper>

        {/* Canvas controls overlay */}
        <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2 pointer-events-none">
          <div className="flex items-center gap-1 bg-gray-900/90 border border-gray-700 rounded-lg px-2 py-1 pointer-events-auto">
            <button
              onClick={() => transformRef.current?.zoomOut()}
              className="w-6 h-6 flex items-center justify-center text-gray-400 hover:text-gray-200 transition-colors text-base"
            >
              −
            </button>
            <button
              onClick={() => transformRef.current?.resetTransform()}
              className="text-xs text-gray-400 hover:text-gray-200 transition-colors w-12 text-center tabular-nums"
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              onClick={() => transformRef.current?.zoomIn()}
              className="w-6 h-6 flex items-center justify-center text-gray-400 hover:text-gray-200 transition-colors"
            >
              +
            </button>
          </div>

          <NewBucketButton />

          <button
            onClick={handleResetLayout}
            className="bg-gray-900/90 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-400 hover:text-gray-200 transition-colors pointer-events-auto"
          >
            Reset layout
          </button>
        </div>

        <div className="absolute bottom-4 left-4 text-[11px] text-gray-400 pointer-events-none">
          Hold <kbd className={KBD}>Space</kbd> + drag or <kbd className={KBD}>←↑↓→</kbd> to pan · Scroll or <kbd className={KBD}>+</kbd> <kbd className={KBD}>−</kbd> to zoom · <kbd className={KBD}>0</kbd> to reset
        </div>
      </div>

      {/* Drag overlay — renders outside the canvas transform at screen coords */}
      <DragOverlay dropAnimation={null}>
        {activeDrag && (
          <div style={{ width: Math.round((BUCKET_WIDTH - 20) / 2), transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            <IssueCard
              issue={activeDrag.issue}
              bucketLabelId={activeDrag.sourceLabelId}
              isOverlay
            />
          </div>
        )}
      </DragOverlay>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          issue={contextMenu.issue}
          bucketLabelId={contextMenu.bucketLabelId}
          labels={labels}
          onClose={() => setContextMenu(null)}
          onMoveToLabel={(label) => moveToLabel(contextMenu.issue, label, contextMenu.bucketLabelId)}
          onAddToLabel={(label) => addLabel(contextMenu.issue, label)}
          onDuplicate={() => addDraftCard({
            id: `draft-${Date.now()}`,
            sourceIssueId: contextMenu.issue.id,
            issue: contextMenu.issue,
          })}
          onRemove={() => {
            if (contextMenu.bucketLabelId === 'draft') {
              if (contextMenu.draftId) removeDraftCard(contextMenu.draftId)
            } else {
              removeLabel(contextMenu.issue, contextMenu.bucketLabelId!)
            }
          }}
        />
      )}
    </DndContext>
  )
}
