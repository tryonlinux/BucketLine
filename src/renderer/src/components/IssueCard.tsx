import { useRef, useState } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { IssueDescription } from './IssueDescription'
import type { LinearIssue, LinearLabel, LinearProject } from '../../../preload/index.d'

const PRIORITY_ICON: Record<number, { icon: string; className: string }> = {
  0: { icon: '—', className: 'text-gray-600' },
  1: { icon: '!!!', className: 'text-red-400 font-bold text-[10px]' },
  2: { icon: '!', className: 'text-orange-400 font-bold' },
  3: { icon: '~', className: 'text-yellow-400 font-bold' },
  4: { icon: '↓', className: 'text-blue-400' },
}

const STATE_COLOR: Record<string, string> = {
  triage: '#8b5cf6',
  backlog: '#6b7280',
  unstarted: '#9ca3af',
  started: '#f59e0b',
  completed: '#10b981',
  canceled: '#ef4444',
}

function ProjectChip({ project }: { project: LinearProject }) {
  const color = project.color ?? '#6b7280'
  return (
    <span
      className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium max-w-[120px]"
      style={{
        backgroundColor: `${color}18`,
        color,
        border: `1px solid ${color}40`,
      }}
      title={project.name}
    >
      <svg className="w-2 h-2 shrink-0" viewBox="0 0 8 8" fill="currentColor">
        <rect x="0" y="0" width="3.5" height="3.5" rx="0.5"/>
        <rect x="4.5" y="0" width="3.5" height="3.5" rx="0.5"/>
        <rect x="0" y="4.5" width="3.5" height="3.5" rx="0.5"/>
        <rect x="4.5" y="4.5" width="3.5" height="3.5" rx="0.5"/>
      </svg>
      <span className="truncate">{project.name}</span>
    </span>
  )
}

interface Props {
  issue: LinearIssue
  bucketLabelId: string | null   // null = Unlabeled bucket, 'draft' = Draft bucket
  draftId?: string               // only for draft cards — used for unique drag ID and data
  isDraft?: boolean
  onRemove?: () => void
  onContextMenu?: (e: React.MouseEvent) => void
  /** When true the card is rendering inside DragOverlay — skip draggable wiring */
  isOverlay?: boolean
}

export function IssueCard({ issue, bucketLabelId, draftId, isDraft, onRemove, onContextMenu, isOverlay }: Props) {
  const draggableId = draftId ? `${draftId}:draft` : `${issue.id}:${bucketLabelId ?? 'unlabeled'}`
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: draggableId,
    data: { issue, sourceLabelId: bucketLabelId, draftId },
    disabled: isOverlay,
  })

  const [showDescription, setShowDescription] = useState(false)
  const infoRef = useRef<HTMLButtonElement>(null)

  const priority = PRIORITY_ICON[issue.priority] ?? PRIORITY_ICON[0]
  const stateColor = issue.state ? (STATE_COLOR[issue.state.type] ?? '#6b7280') : '#6b7280'
  const showRemove = !isOverlay && !!onRemove

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`group relative rounded-lg p-3 text-left w-full transition-all cursor-grab active:cursor-grabbing ${
        isDraft
          ? 'bg-gray-800/50 border border-dashed border-gray-600'
          : 'bg-gray-800 border border-gray-700/50 hover:border-gray-600 hover:shadow-lg hover:shadow-black/30'
      } ${isDragging ? 'opacity-30' : ''} ${isOverlay ? 'shadow-2xl shadow-black/60 rotate-1' : ''}`}
      onContextMenu={onContextMenu}
    >
      {isDraft && (
        <span className="absolute top-2 left-2 text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
          Draft
        </span>
      )}

      {/* Info button — top-right when no remove, left of remove when both visible */}
      {!isOverlay && (
        <button
          ref={infoRef}
          onClick={(e) => { e.stopPropagation(); setShowDescription((v) => !v) }}
          className={`absolute top-2 w-4 h-4 rounded-full hover:bg-gray-700 opacity-30 group-hover:opacity-100 transition-opacity flex items-center justify-center ${
            showRemove ? 'right-7' : 'right-2'
          } ${showDescription ? '!opacity-100 text-accent-400' : 'text-gray-400 hover:text-gray-200'}`}
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </button>
      )}

      {showRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove?.() }}
          className="absolute top-2 right-2 w-4 h-4 rounded-full text-gray-400 hover:text-gray-200 hover:bg-gray-700 opacity-30 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs leading-none"
        >
          ×
        </button>
      )}

      <div className={`flex items-center gap-1.5 mb-1.5 ${isDraft ? 'mt-3' : ''}`}>
        <span className={`text-[11px] ${priority.className}`}>{priority.icon}</span>
        <span className="text-[11px] text-gray-500 font-mono">{issue.identifier}</span>
      </div>

      <p className="text-[13px] text-gray-200 leading-snug line-clamp-2 mb-2">
        {issue.title}
      </p>

      <div className="flex items-center gap-1.5 flex-wrap">
        {issue.state && (
          <span className="flex items-center gap-1 text-[11px] text-gray-400">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: stateColor }} />
            {issue.state.name}
          </span>
        )}
        {issue.labels.map((label: LinearLabel) => (
          <span
            key={label.id}
            className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
            style={{
              backgroundColor: `${label.color}22`,
              color: label.color,
              border: `1px solid ${label.color}44`,
            }}
          >
            {label.name}
          </span>
        ))}
        {issue.project && <ProjectChip project={issue.project} />}
      </div>

      {showDescription && infoRef.current && (
        <IssueDescription
          issueId={issue.id}
          anchorEl={infoRef.current}
          onClose={() => setShowDescription(false)}
        />
      )}
    </div>
  )
}
