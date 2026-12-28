import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { toast } from './Toast'

// Linear's built-in label palette
const COLORS = ['#bec2c8', '#95a2b3', '#5e6ad2', '#26b5ce', '#4cb782', '#0f783c', '#f2c94c', '#f2994a', '#eb5757', '#bb87fc']

// Creates a new Linear label for the selected team, which appears as a new bucket
export function NewBucketButton(): React.JSX.Element {
  const selectedTeam = useAppStore((s) => s.selectedTeam)
  const addTeamLabel = useAppStore((s) => s.addTeamLabel)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[2])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onMouseDown(e: MouseEvent): void {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [open])

  function toggle(): void {
    setOpen((o) => !o)
    setName('')
    setError(null)
  }

  async function handleCreate(): Promise<void> {
    const trimmed = name.trim()
    if (!trimmed || !selectedTeam || saving) return
    setSaving(true)
    setError(null)
    const result = await window.linear.createLabel({ teamId: selectedTeam.id, name: trimmed, color })
    setSaving(false)
    if (result.error || !result.data) {
      setError(result.error ?? 'Failed to create label')
      return
    }
    addTeamLabel(result.data)
    toast(`Created bucket "${result.data.name}"`, 'success')
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative pointer-events-auto">
      {open && (
        <div className="absolute bottom-full right-0 mb-2 w-64 bg-gray-900 border border-gray-700 rounded-lg shadow-xl shadow-black/50 p-3 space-y-3">
          <div className="text-[12px] font-medium text-gray-300">New bucket</div>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate()
              if (e.key === 'Escape') setOpen(false)
            }}
            placeholder="Label name"
            autoFocus
            className="w-full text-[12px] rounded px-2 py-1.5 bg-gray-800 border border-gray-700 text-gray-200 placeholder-gray-600 outline-none focus:border-accent-500/60"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => setColor(c)}
                className={`w-5 h-5 rounded-full transition-transform hover:scale-110 ${
                  color === c ? 'ring-2 ring-offset-2 ring-offset-gray-900 ring-gray-400' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <label
              title="Custom color"
              className={`relative w-5 h-5 rounded-full overflow-hidden cursor-pointer border border-gray-600 ${
                COLORS.includes(color) ? '' : 'ring-2 ring-offset-2 ring-offset-gray-900 ring-gray-400'
              }`}
              style={{ background: COLORS.includes(color) ? 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' : color }}
            >
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
          </div>
          {error && <p className="text-[11px] text-red-400">{error}</p>}
          <button
            onClick={handleCreate}
            disabled={!name.trim() || saving}
            className="w-full bg-accent-600 hover:bg-accent-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[12px] font-medium rounded-md py-1.5 transition-colors"
          >
            {saving ? 'Creating…' : 'Create'}
          </button>
        </div>
      )}
      <button
        onClick={toggle}
        className="bg-gray-900/90 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-gray-400 hover:text-gray-200 transition-colors"
      >
        + New bucket
      </button>
    </div>
  )
}
