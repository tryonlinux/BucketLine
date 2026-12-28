import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '../store/appStore'
import { useLinear } from '../hooks/useLinear'

const STATE_TYPES = [
  { type: 'triage',    label: 'Triage',      color: '#8b5cf6' },
  { type: 'backlog',   label: 'Backlog',     color: '#6b7280' },
  { type: 'unstarted', label: 'Todo',        color: '#9ca3af' },
  { type: 'started',   label: 'In Progress', color: '#f59e0b' },
  { type: 'completed', label: 'Done',        color: '#10b981' },
  { type: 'canceled',  label: 'Cancelled',   color: '#ef4444' },
]

const TERMINAL_STATE_TYPES = new Set(['completed', 'canceled'])
// State types hidden by default — badge only shows when user deviates from these defaults
const DEFAULT_HIDDEN = new Set(['completed', 'canceled'])

interface DropdownProps {
  label: string
  activeCount: number
  open: boolean
  onToggle: () => void
  onClose: () => void
  children: React.ReactNode
}

function FilterDropdown({ label, activeCount, open, onToggle, onClose, children }: DropdownProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={onToggle}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors border ${
          activeCount > 0
            ? 'bg-accent-500/20 border-accent-500/40 text-accent-300'
            : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-gray-200 hover:border-gray-600'
        }`}
      >
        {label}
        {activeCount > 0 && (
          <span className="bg-accent-500 text-white text-[10px] rounded-full w-4 h-4 flex items-center justify-center leading-none">
            {activeCount}
          </span>
        )}
        <svg className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 12 12" fill="none">
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-gray-900 border border-gray-700 rounded-lg shadow-xl shadow-black/50 min-w-[180px] max-h-72 overflow-y-auto py-1">
          {children}
        </div>
      )}
    </div>
  )
}

interface OptionProps {
  label: string
  color?: string
  checked: boolean
  dimmed?: boolean
  onToggle: () => void
}

function FilterOption({ label, color, checked, dimmed, onToggle }: OptionProps) {
  return (
    <button
      onClick={onToggle}
      className="w-full flex items-center gap-2.5 px-3 py-1.5 text-[12px] text-left hover:bg-gray-800 transition-colors"
    >
      <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
        checked ? 'bg-accent-500 border-accent-500' : 'border-gray-600'
      }`}>
        {checked && (
          <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 10 10" fill="none">
            <path d="M2 5l2.5 2.5L8 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        )}
      </span>
      {color && <span className={`w-2 h-2 rounded-full shrink-0 ${dimmed ? 'opacity-40' : ''}`} style={{ backgroundColor: color }} />}
      <span className={checked ? 'text-gray-100' : dimmed ? 'text-gray-600' : 'text-gray-400'}>{label}</span>
    </button>
  )
}

export function FilterBar() {
  const [openDropdown, setOpenDropdown] = useState<'status' | 'labels' | null>(null)

  const { filters, setFilters, clearFilters, getAllStates, labels, selectedTeam } = useAppStore(
    useShallow((s) => ({
      filters: s.filters,
      setFilters: s.setFilters,
      clearFilters: s.clearFilters,
      getAllStates: s.getAllStates,
      labels: s.labels,
      selectedTeam: s.selectedTeam,
    }))
  )
  const { loadIssues } = useLinear()

  const activeStates = getAllStates()
  // Always show all state types; terminal ones are always visible even if not loaded yet
  const visibleStateTypes = STATE_TYPES.filter((st) =>
    activeStates.some((s) => s.type === st.type) || TERMINAL_STATE_TYPES.has(st.type)
  )

  // Badge counts only non-default deviations: non-terminal state hidden, or terminal state un-hidden
  const activeStatusCount = visibleStateTypes.filter((st) => {
    const isHidden = filters.hiddenStateTypes.includes(st.type)
    return DEFAULT_HIDDEN.has(st.type) ? !isHidden : isHidden
  }).length
  // Count only labels that still exist — saved IDs may refer to deleted labels
  const activeLabelCount = labels.filter((l) => filters.hiddenLabelIds.includes(l.id)).length

  const hasFilters = activeStatusCount > 0 || activeLabelCount > 0

  function toggleStateType(type: string) {
    const isHidden = filters.hiddenStateTypes.includes(type)
    const next = isHidden
      ? filters.hiddenStateTypes.filter((t) => t !== type)
      : [...filters.hiddenStateTypes, type]
    setFilters({ hiddenStateTypes: next })

    // Re-fetch when toggling terminal states — they're excluded from API by default
    if (TERMINAL_STATE_TYPES.has(type) && selectedTeam) {
      const excludeStateTypes = ['completed', 'canceled'].filter((t) => next.includes(t))
      loadIssues(selectedTeam.id, excludeStateTypes)
    }
  }

  function toggleLabel(labelId: string) {
    const next = filters.hiddenLabelIds.includes(labelId)
      ? filters.hiddenLabelIds.filter((id) => id !== labelId)
      : [...filters.hiddenLabelIds, labelId]
    setFilters({ hiddenLabelIds: next })
    // Hidden labels are remembered per team
    if (selectedTeam) window.linear.setHiddenLabels(selectedTeam.id, next)
  }

  if (visibleStateTypes.length === 0 && labels.length === 0) return null

  return (
    <>
      {visibleStateTypes.length > 0 && (
        <FilterDropdown
          label="Status"
          activeCount={activeStatusCount}
          open={openDropdown === 'status'}
          onToggle={() => setOpenDropdown(openDropdown === 'status' ? null : 'status')}
          onClose={() => setOpenDropdown(null)}
        >
          {visibleStateTypes.map((st) => {
            const checked = !filters.hiddenStateTypes.includes(st.type)
            return (
              <FilterOption
                key={st.type}
                label={st.label}
                color={st.color}
                checked={checked}
                dimmed={TERMINAL_STATE_TYPES.has(st.type) && !checked}
                onToggle={() => toggleStateType(st.type)}
              />
            )
          })}
        </FilterDropdown>
      )}

      {labels.length > 0 && (
        <FilterDropdown
          label="Labels"
          activeCount={activeLabelCount}
          open={openDropdown === 'labels'}
          onToggle={() => setOpenDropdown(openDropdown === 'labels' ? null : 'labels')}
          onClose={() => setOpenDropdown(null)}
        >
          {labels.map((label) => (
            <FilterOption
              key={label.id}
              label={label.name}
              color={label.color}
              checked={!filters.hiddenLabelIds.includes(label.id)}
              onToggle={() => toggleLabel(label.id)}
            />
          ))}
        </FilterDropdown>
      )}

      {hasFilters && (
        <button
          onClick={() => {
            clearFilters()
            if (selectedTeam) window.linear.setHiddenLabels(selectedTeam.id, [])
            setOpenDropdown(null)
          }}
          className="text-[11px] text-gray-500 hover:text-gray-300 px-1 transition-colors"
        >
          Clear
        </button>
      )}
    </>
  )
}
