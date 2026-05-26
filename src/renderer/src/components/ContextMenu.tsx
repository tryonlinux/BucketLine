import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { LinearIssue, LinearLabel } from '../../../preload/index.d'

interface Props {
  x: number
  y: number
  issue: LinearIssue
  bucketLabelId: string | null  // null = Unlabeled, 'draft' = Draft
  labels: LinearLabel[]
  onClose: () => void
  onMoveToLabel: (label: LinearLabel) => void
  onAddToLabel: (label: LinearLabel) => void
  onDuplicate: () => void
  onRemove: () => void
}

const MENU_WIDTH = 200
const SUBMENU_WIDTH = 200

export function ContextMenu({
  x, y, issue, bucketLabelId, labels,
  onClose, onMoveToLabel, onAddToLabel, onDuplicate, onRemove,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [activeSubmenu, setActiveSubmenu] = useState<'move' | 'add' | null>(null)
  const [menuPos, setMenuPos] = useState({ x, y })
  const [submenuLeft, setSubmenuLeft] = useState(true) // submenu opens to the right by default

  useEffect(() => {
    // Clamp menu to viewport
    const vw = window.innerWidth
    const vh = window.innerHeight
    const el = menuRef.current
    if (!el) return
    const h = el.offsetHeight
    const adjustedX = x + MENU_WIDTH > vw ? vw - MENU_WIDTH - 8 : x
    const adjustedY = y + h > vh ? Math.max(8, vh - h - 8) : y
    setMenuPos({ x: adjustedX, y: adjustedY })
    // Determine if submenus should open left or right
    setSubmenuLeft(adjustedX + MENU_WIDTH + SUBMENU_WIDTH <= vw)
  }, [x, y])

  // Dismiss on click-outside or Escape
  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const isDraftCard = bucketLabelId === 'draft'
  const showMove = bucketLabelId !== null && !isDraftCard
  const showRemove = bucketLabelId !== null && !isDraftCard

  // Labels available for "Move to" — exclude the current bucket label
  const moveLabels = labels.filter((l) => l.id !== bucketLabelId)
  // Labels available for "Add to" — exclude labels the issue already has
  const addLabels = labels.filter((l) => !issue.labelIds.includes(l.id))

  const submenuOffset = submenuLeft ? MENU_WIDTH - 2 : -SUBMENU_WIDTH + 2

  function handleCopy() {
    navigator.clipboard.writeText(issue.identifier).catch(() => {})
    onClose()
  }

  function handleOpenInLinear() {
    window.linear.openExternal(issue.url)
    onClose()
  }

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-[99999] min-w-[200px] bg-gray-900 border border-gray-700 rounded-lg shadow-2xl shadow-black/60 py-1 text-[12px] text-gray-300"
      style={{ left: menuPos.x, top: menuPos.y, width: MENU_WIDTH }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Open in Linear */}
      <MenuItem
        label="Open in Linear"
        shortcut="↗"
        onClick={handleOpenInLinear}
        onEnter={() => setActiveSubmenu(null)}
      />

      <Separator />

      {/* Move to bucket */}
      {showMove && (
        <MenuItem
          label="Move to bucket"
          hasSubmenu
          disabled={moveLabels.length === 0}
          onEnter={() => setActiveSubmenu('move')}
          onClick={() => setActiveSubmenu((s) => s === 'move' ? null : 'move')}
        >
          {activeSubmenu === 'move' && moveLabels.length > 0 && (
            <LabelSubmenu
              labels={moveLabels}
              offsetX={submenuOffset}
              onSelect={(label) => { onMoveToLabel(label); onClose() }}
              onMouseEnter={() => setActiveSubmenu('move')}
            />
          )}
        </MenuItem>
      )}

      {/* Add to bucket */}
      <MenuItem
        label="Add to bucket"
        hasSubmenu
        disabled={addLabels.length === 0}
        onEnter={() => setActiveSubmenu('add')}
        onClick={() => setActiveSubmenu((s) => s === 'add' ? null : 'add')}
      >
        {activeSubmenu === 'add' && addLabels.length > 0 && (
          <LabelSubmenu
            labels={addLabels}
            offsetX={submenuOffset}
            onSelect={(label) => { onAddToLabel(label); onClose() }}
            onMouseEnter={() => setActiveSubmenu('add')}
          />
        )}
      </MenuItem>

      <Separator />

      {/* Duplicate (only for non-draft cards) */}
      {!isDraftCard && (
        <MenuItem
          label="Duplicate to Draft"
          onEnter={() => setActiveSubmenu(null)}
          onClick={() => { onDuplicate(); onClose() }}
        />
      )}

      {/* Remove from bucket */}
      {showRemove && (
        <MenuItem
          label="Remove from bucket"
          danger
          onEnter={() => setActiveSubmenu(null)}
          onClick={() => { onRemove(); onClose() }}
        />
      )}

      {/* Discard draft */}
      {isDraftCard && (
        <MenuItem
          label="Discard draft"
          danger
          onEnter={() => setActiveSubmenu(null)}
          onClick={() => { onRemove(); onClose() }}
        />
      )}

      <Separator />

      {/* Copy issue ID */}
      <MenuItem
        label="Copy issue ID"
        shortcut={issue.identifier}
        onEnter={() => setActiveSubmenu(null)}
        onClick={handleCopy}
      />
    </div>,
    document.body
  )
}

function Separator() {
  return <div className="my-1 border-t border-gray-800" />
}

interface MenuItemProps {
  label: string
  shortcut?: string
  hasSubmenu?: boolean
  disabled?: boolean
  danger?: boolean
  onClick?: () => void
  onEnter?: () => void
  children?: React.ReactNode
}

function MenuItem({ label, shortcut, hasSubmenu, disabled, danger, onClick, onEnter, children }: MenuItemProps) {
  return (
    <div
      className="relative"
      onMouseEnter={onEnter}
    >
      <button
        disabled={disabled}
        onClick={disabled ? undefined : onClick}
        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors disabled:opacity-40 disabled:cursor-default ${
          danger
            ? 'text-red-400 hover:bg-red-500/10'
            : 'text-gray-300 hover:bg-gray-800'
        } ${disabled ? '' : 'cursor-default'}`}
      >
        <span>{label}</span>
        <span className="text-gray-600 text-[11px] shrink-0">
          {hasSubmenu ? '›' : shortcut}
        </span>
      </button>
      {children}
    </div>
  )
}

interface LabelSubmenuProps {
  labels: LinearLabel[]
  offsetX: number
  onSelect: (label: LinearLabel) => void
  onMouseEnter: () => void
}

function LabelSubmenu({ labels, offsetX, onSelect, onMouseEnter }: LabelSubmenuProps) {
  return (
    <div
      className="absolute top-0 bg-gray-900 border border-gray-700 rounded-lg shadow-2xl shadow-black/60 py-1 max-h-64 overflow-y-auto"
      style={{ left: offsetX, minWidth: SUBMENU_WIDTH, zIndex: 100000 }}
      onMouseEnter={onMouseEnter}
    >
      {labels.map((label) => (
        <button
          key={label.id}
          onClick={() => onSelect(label)}
          className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[12px] text-gray-300 hover:bg-gray-800 transition-colors cursor-default"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: label.color }}
          />
          {label.name}
        </button>
      ))}
    </div>
  )
}
