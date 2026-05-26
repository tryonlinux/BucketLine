import { useCallback, useEffect, useRef, useState } from 'react'
import { useTransformContext } from 'react-zoom-pan-pinch'
import { useDroppable } from '@dnd-kit/core'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '../store/appStore'
import { useLinear } from '../hooks/useLinear'
import { IssueCard } from './IssueCard'
import type { LinearIssue, LinearLabel, BucketPosition } from '../../../preload/index.d'

interface Props {
  labelId: string | null   // null = Unlabeled, 'draft' = Draft
  label?: LinearLabel
  position: BucketPosition
  onPositionChange: (pos: BucketPosition) => void
  onPositionCommit: (pos: BucketPosition) => void
  onHeightChange: (height: number) => void
  onContextMenu: (e: React.MouseEvent, issue: LinearIssue, bucketLabelId: string | null, draftId?: string) => void
}

const DEFAULT_WIDTH = 580
const DEFAULT_MAX_HEIGHT = 380
const MIN_WIDTH = 280
const MIN_HEIGHT = 120

function getGridCols(width: number): string {
  if (width < 380) return 'grid-cols-1'
  if (width < 700) return 'grid-cols-2'
  return 'grid-cols-3'
}

export function Bucket({ labelId, label, position, onPositionChange, onPositionCommit, onHeightChange, onContextMenu }: Props) {
  const transformContext = useTransformContext()
  const { removeLabel } = useLinear()
  const issues = useAppStore(useShallow((s) => s.getIssuesForLabel(labelId)))
  const draftCards = useAppStore(useShallow((s) => s.draftCards))
  const removeDraftCard = useAppStore((s) => s.removeDraftCard)
  const [searchQuery, setSearchQuery] = useState('')

  const posRef = useRef(position)
  posRef.current = position

  const isDraft = labelId === 'draft'
  const isUnlabeled = labelId === null

  const currentWidth = position.width ?? DEFAULT_WIDTH
  const currentHeight = position.height  // undefined = auto

  const droppableId = `bucket-${labelId ?? 'unlabeled'}`
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: droppableId,
    disabled: isDraft || isUnlabeled,
  })

  // Combine droppable ref with native wheel-stop listener
  const cardsElRef = useRef<HTMLDivElement | null>(null)
  const setCardsRef = useCallback(
    (el: HTMLDivElement | null) => {
      cardsElRef.current = el
      setDropRef(el)
    },
    [setDropRef]
  )

  useEffect(() => {
    const el = cardsElRef.current
    if (!el) return
    const stop = (e: WheelEvent) => e.stopPropagation()
    el.addEventListener('wheel', stop)
    return () => el.removeEventListener('wheel', stop)
  }, [])

  // Header drag — moves the bucket in canvas space
  function handleHeaderMouseDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()

    const startX = posRef.current.x
    const startY = posRef.current.y
    const startMouseX = e.clientX
    const startMouseY = e.clientY

    function onMove(ev: MouseEvent) {
      const scale = transformContext.state.scale
      onPositionChange({
        ...posRef.current,
        x: startX + (ev.clientX - startMouseX) / scale,
        y: startY + (ev.clientY - startMouseY) / scale,
      })
    }

    function onUp() {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      onPositionCommit(posRef.current)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  // Right-edge drag — resizes width
  function handleRightEdgeMouseDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()

    const startWidth = posRef.current.width ?? DEFAULT_WIDTH
    const startMouseX = e.clientX

    function onMove(ev: MouseEvent) {
      const scale = transformContext.state.scale
      const newWidth = Math.max(MIN_WIDTH, startWidth + (ev.clientX - startMouseX) / scale)
      onPositionChange({ ...posRef.current, width: newWidth })
    }

    function onUp() {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      onPositionCommit(posRef.current)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  // Bottom-edge drag — resizes height
  function handleBottomEdgeMouseDown(e: React.MouseEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()

    const startHeight = posRef.current.height ?? DEFAULT_MAX_HEIGHT
    const startMouseY = e.clientY

    function onMove(ev: MouseEvent) {
      const scale = transformContext.state.scale
      const newHeight = Math.max(MIN_HEIGHT, startHeight + (ev.clientY - startMouseY) / scale)
      onPositionChange({ ...posRef.current, height: newHeight })
    }

    function onUp() {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      onPositionCommit(posRef.current)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  // Report actual rendered height for overlap detection
  const outerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = outerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => onHeightChange(el.offsetHeight))
    ro.observe(el)
    onHeightChange(el.offsetHeight)
    return () => ro.disconnect()
  }, [onHeightChange])

  const headerColor = label?.color ?? (isUnlabeled ? '#6b7280' : 'var(--accent-500)')
  const headerTitle = label?.name ?? (isUnlabeled ? 'Unlabeled' : 'Draft')
  const dropHighlight = isOver && !isDraft && !isUnlabeled
  const gridCols = getGridCols(currentWidth)

  const q = searchQuery.toLowerCase()
  const filteredIssues = q
    ? issues.filter((i) => i.title.toLowerCase().includes(q) || i.identifier.toLowerCase().includes(q))
    : issues
  const filteredDrafts = q
    ? draftCards.filter((d) => d.issue.title.toLowerCase().includes(q) || d.issue.identifier.toLowerCase().includes(q))
    : draftCards

  const displayCount = isDraft ? draftCards.length : issues.length
  const filteredCount = isDraft ? filteredDrafts.length : filteredIssues.length

  return (
    <div
      ref={outerRef}
      className="absolute select-none"
      style={{ left: position.x, top: position.y, width: currentWidth }}
    >
      <div
        className={`rounded-xl border flex flex-col overflow-hidden transition-colors ${
          isDraft
            ? 'bg-gray-900/60 border-dashed border-gray-700'
            : dropHighlight
            ? 'bg-gray-800 border-accent-500/60'
            : 'bg-gray-900 border-gray-800'
        }`}
        style={currentHeight !== undefined ? { height: currentHeight } : { maxHeight: DEFAULT_MAX_HEIGHT }}
      >
        {/* Header — drag handle; input inside is non-draggable */}
        <div
          onMouseDown={handleHeaderMouseDown}
          className="flex items-center gap-2.5 px-3 py-2 cursor-grab active:cursor-grabbing shrink-0 border-b border-gray-800"
          style={{ borderTop: `3px solid ${headerColor}` }}
        >
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: headerColor }} />
          <span className="text-sm font-medium text-gray-200 shrink-0 max-w-[40%] truncate">{headerTitle}</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setSearchQuery('') }}
            placeholder="search…"
            className={`flex-1 min-w-0 text-[12px] rounded px-2 py-0.5 bg-gray-800/70 border text-gray-200 placeholder-gray-600 outline-none cursor-text transition-colors ${
              q ? 'border-accent-500/50' : 'border-gray-700/60 focus:border-gray-600'
            }`}
          />
          <span className="text-xs text-gray-500 shrink-0">
            {q && filteredCount !== displayCount ? `${filteredCount}/` : ''}{displayCount}
          </span>
        </div>

        {/* Cards */}
        <div
          ref={setCardsRef}
          className={`flex-1 overflow-y-auto p-2 grid ${gridCols} gap-2 content-start min-h-[60px]`}
        >
          {isDraft ? (
            draftCards.length === 0 ? (
              <p className="col-span-full text-[11px] text-gray-600 text-center py-4 px-2">
                Right-click a card and select Duplicate
              </p>
            ) : filteredDrafts.length === 0 ? (
              <p className="col-span-full text-[11px] text-gray-600 text-center py-4">No matches</p>
            ) : (
              filteredDrafts.map((draft) => (
                <IssueCard
                  key={draft.id}
                  issue={draft.issue}
                  bucketLabelId="draft"
                  draftId={draft.id}
                  isDraft
                  onRemove={() => removeDraftCard(draft.id)}
                  onContextMenu={(e) => onContextMenu(e, draft.issue, 'draft', draft.id)}
                />
              ))
            )
          ) : issues.length === 0 ? (
            <p className="col-span-full text-[11px] text-gray-600 text-center py-4">No issues</p>
          ) : filteredIssues.length === 0 ? (
            <p className="col-span-full text-[11px] text-gray-600 text-center py-4">No matches</p>
          ) : (
            filteredIssues.map((issue) => (
              <IssueCard
                key={issue.id}
                issue={issue}
                bucketLabelId={labelId}
                onRemove={labelId !== null ? () => removeLabel(issue, labelId) : undefined}
                onContextMenu={(e) => onContextMenu(e, issue, labelId)}
              />
            ))
          )}
        </div>
      </div>

      {/* Right-edge resize handle */}
      <div
        className="absolute top-0 right-0 h-full w-2 cursor-ew-resize z-10 group/resize"
        style={{ marginRight: -4 }}
        onMouseDown={handleRightEdgeMouseDown}
      >
        <div className="absolute inset-y-4 left-1/2 -translate-x-1/2 w-0.5 rounded-full bg-gray-600 opacity-0 group-hover/resize:opacity-100 transition-opacity" />
      </div>

      {/* Bottom-edge resize handle */}
      <div
        className="absolute bottom-0 left-0 w-full h-2 cursor-ns-resize z-10 group/resize-bottom"
        style={{ marginBottom: -4 }}
        onMouseDown={handleBottomEdgeMouseDown}
      >
        <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 h-0.5 rounded-full bg-gray-600 opacity-0 group-hover/resize-bottom:opacity-100 transition-opacity" />
      </div>

      {/* Bottom-right corner handle */}
      <div
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-20"
        style={{ marginRight: -4, marginBottom: -4 }}
        onMouseDown={(e) => {
          if (e.button !== 0) return
          e.preventDefault()
          e.stopPropagation()

          const startWidth = posRef.current.width ?? DEFAULT_WIDTH
          const startHeight = posRef.current.height ?? DEFAULT_MAX_HEIGHT
          const startMouseX = e.clientX
          const startMouseY = e.clientY

          function onMove(ev: MouseEvent) {
            const scale = transformContext.state.scale
            onPositionChange({
              ...posRef.current,
              width: Math.max(MIN_WIDTH, startWidth + (ev.clientX - startMouseX) / scale),
              height: Math.max(MIN_HEIGHT, startHeight + (ev.clientY - startMouseY) / scale),
            })
          }

          function onUp() {
            document.removeEventListener('mousemove', onMove)
            document.removeEventListener('mouseup', onUp)
            onPositionCommit(posRef.current)
          }

          document.addEventListener('mousemove', onMove)
          document.addEventListener('mouseup', onUp)
        }}
      />
    </div>
  )
}
