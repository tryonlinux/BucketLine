import { useCallback, useEffect, useRef, useState } from 'react'
import type { LinearTeam } from '../../../preload/index.d'
import { useAppStore } from '../store/appStore'
import { useLinear } from '../hooks/useLinear'

interface Props {
  onClearKey: () => void
}

export function ProjectSelector({ onClearKey }: Props) {
  const { selectedTeam, setSelectedTeam, setFilters } = useAppStore()
  const { loadIssues, refresh } = useLinear()

  const [teams, setTeams] = useState<LinearTeam[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Selects a team, restores its saved hidden labels, then loads its issues
  const openTeam = useCallback(async (team: LinearTeam) => {
    setSelectedTeam(team)
    const hiddenLabelIds = await window.linear.getHiddenLabels(team.id)
    // Ignore if the user switched teams while this was loading
    if (useAppStore.getState().selectedTeam?.id === team.id) setFilters({ hiddenLabelIds })
    await loadIssues(team.id)
  }, [setSelectedTeam, setFilters, loadIssues])

  useEffect(() => {
    async function fetchTeams() {
      const result = await window.linear.getTeams()
      if (result.data) setTeams(result.data)
      setLoading(false)

      const lastId = await window.linear.getLastTeam()
      if (lastId && result.data) {
        const last = result.data.find(t => t.id === lastId)
        if (last) await openTeam(last)
      }
    }
    fetchTeams()
  }, [openTeam])

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  async function selectTeam(team: LinearTeam) {
    setOpen(false)
    window.linear.setLastTeam(team.id)
    await openTeam(team)
  }

  async function handleSync() {
    if (!selectedTeam || syncing) return
    setSyncing(true)
    await refresh()
    setSyncing(false)
  }

  return (
    <div className="flex items-center gap-1">
      {/* Team dropdown */}
      <div className="relative" ref={dropdownRef}>
        <button
          onClick={() => setOpen(o => !o)}
          disabled={loading}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border bg-gray-800 border-gray-700 text-gray-300 hover:text-gray-100 hover:border-gray-600 transition-colors disabled:opacity-50"
        >
          {loading ? (
            <span className="text-gray-500">Loading…</span>
          ) : selectedTeam ? (
            <>
              <span className="text-gray-600 font-mono">{selectedTeam.key}</span>
              <span>{selectedTeam.name}</span>
            </>
          ) : (
            <span className="text-gray-500">Select team…</span>
          )}
          <svg className="w-3 h-3 text-gray-500 shrink-0 ml-0.5" viewBox="0 0 12 12" fill="none">
            <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>

        {open && (
          <div className="absolute top-full left-0 mt-1 w-56 bg-gray-900 border border-gray-700 rounded-lg shadow-xl z-50 py-1 max-h-80 overflow-y-auto">
            {teams.length === 0 ? (
              <div className="px-3 py-2 text-[12px] text-gray-500">No teams found</div>
            ) : (
              teams.map(t => (
                <button
                  key={t.id}
                  onClick={() => selectTeam(t)}
                  className={`w-full text-left px-3 py-1.5 text-[12px] transition-colors hover:bg-gray-800 flex items-center gap-2 ${
                    selectedTeam?.id === t.id ? 'text-accent-400' : 'text-gray-300'
                  }`}
                >
                  <span className="text-gray-500 font-mono text-[10px]">{t.key}</span>
                  {t.name}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Refresh */}
      {selectedTeam && (
        <button
          onClick={handleSync}
          disabled={syncing}
          title="Refresh issues"
          className="p-1 text-gray-500 hover:text-gray-300 transition-colors disabled:opacity-40 rounded-md hover:bg-gray-800"
        >
          <svg className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      )}

      {/* Settings / disconnect */}
      <button
        onClick={onClearKey}
        title="Disconnect workspace"
        className="p-1 text-gray-500 hover:text-gray-300 transition-colors rounded-md hover:bg-gray-800"
      >
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      </button>

      {/* Buy me a coffee */}
      <div className="relative group">
        <button
          onClick={() => window.linear.openExternal('https://buymeacoffee.com/tryomas')}
          className="p-1 text-gray-600 hover:text-yellow-400 transition-colors rounded-md hover:bg-gray-800 text-sm leading-none"
        >
          ☕
        </button>
        <div className="pointer-events-none absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2 py-1 rounded bg-gray-800 border border-gray-700 text-[11px] text-gray-300 whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-50">
          Enjoying BucketLine? Buy me a coffee!
        </div>
      </div>
    </div>
  )
}
