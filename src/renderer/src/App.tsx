import { useEffect, useState } from 'react'
import { ApiKeySetup } from './components/ApiKeySetup'
import { ProjectSelector } from './components/ProjectSelector'
import { BucketCanvas } from './components/BucketCanvas'
import { FilterBar } from './components/FilterBar'
import { Toaster } from './components/Toast'
import { useAppStore } from './store/appStore'
import { useLinear } from './hooks/useLinear'

const THEMES = [
  { id: 'linear-light', color: '#5e6ad2', bg: '#f1f5f9' },
  { id: 'linear-dark',  color: '#5e6ad2', bg: '#141518' },
  { id: 'violet',       color: '#8b5cf6', bg: '#111827' },
  { id: 'rose',         color: '#f43f5e', bg: '#111827' },
  { id: 'emerald',      color: '#10b981', bg: '#111827' },
  { id: 'amber',        color: '#f59e0b', bg: '#111827' },
  { id: 'cyan',         color: '#06b6d4', bg: '#111827' },
]

function ThemePicker({ theme, onChange }: { theme: string; onChange: (t: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      {THEMES.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          title={t.id === 'linear-light' ? 'Linear Light' : t.id === 'linear-dark' ? 'Linear Dark' : t.id[0].toUpperCase() + t.id.slice(1)}
          className={`w-3 h-3 rounded-full transition-all hover:scale-125 ${
            theme === t.id ? 'scale-125 ring-1 ring-white/40 ring-offset-1 ring-offset-gray-900' : 'opacity-50 hover:opacity-100'
          }`}
          style={{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }}
        />
      ))}
    </div>
  )
}

function App(): React.JSX.Element {
  const { apiKey, setAuth, clearAuth, selectedTeam, isLoading, loadError, setLoadError } = useAppStore()
  const { loadIssues } = useLinear()
  const [checking, setChecking] = useState(true)
  const [theme, setThemeState] = useState(() => localStorage.getItem('theme') ?? 'linear-light')

  function setTheme(t: string) {
    document.documentElement.setAttribute('data-theme', t)
    localStorage.setItem('theme', t)
    setThemeState(t)
  }

  useEffect(() => {
    async function restore() {
      const stored = await window.linear.getApiKey()
      if (stored) {
        const result = await window.linear.validateKey(stored)
        if (result.data) setAuth(stored, result.data)
      }
      setChecking(false)
    }
    restore()
  }, [setAuth])

  async function handleClearKey() {
    await window.linear.clearApiKey()
    clearAuth()
  }

  function handleRetry() {
    if (!selectedTeam) return
    setLoadError(null)
    loadIssues(selectedTeam.id)
  }

  if (checking) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="w-5 h-5 border-2 border-accent-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!apiKey) return <ApiKeySetup />

  return (
    <div className="h-screen bg-gray-950 flex flex-col text-gray-100 overflow-hidden">
      {/* Title bar — drag region, macOS traffic light clearance */}
      <header
        className="flex items-center justify-center h-10 bg-gray-900 shrink-0"
        style={{
          paddingLeft: navigator.platform.startsWith('Mac') ? 80 : 16,
          WebkitAppRegion: 'drag',
        } as React.CSSProperties}
      >
        <span className="text-sm font-medium text-gray-400 select-none tracking-wide pointer-events-none">
          Linear Buckets
        </span>
      </header>

      {/* Controls bar */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-gray-800 bg-gray-900 shrink-0">
        <ProjectSelector onClearKey={handleClearKey} />
        {selectedTeam && !isLoading && !loadError && (
          <>
            <span className="w-px h-4 bg-gray-700/60 shrink-0 mx-1" />
            <FilterBar />
          </>
        )}
        <div className="ml-auto">
          <ThemePicker theme={theme} onChange={setTheme} />
        </div>
      </div>

      {/* Canvas area */}
      <main className="flex-1 relative overflow-hidden">
        {!selectedTeam && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-10 h-10 rounded-xl bg-gray-800 border border-gray-700 flex items-center justify-center mb-1">
              <svg className="w-5 h-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M3 7h18M3 12h18M3 17h18" />
              </svg>
            </div>
            <p className="text-gray-500 text-sm">Select a team to view your buckets</p>
          </div>
        )}

        {selectedTeam && isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <div className="w-6 h-6 border-2 border-accent-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-gray-600 text-[13px]">Loading issues…</span>
          </div>
        )}

        {selectedTeam && loadError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-1">
              <svg className="w-5 h-5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
              </svg>
            </div>
            <div className="text-center">
              <p className="text-gray-300 text-sm font-medium mb-1">Failed to load issues</p>
              <p className="text-gray-600 text-[12px] max-w-xs">{loadError}</p>
            </div>
            <button
              onClick={handleRetry}
              className="px-4 py-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg text-[12px] text-gray-300 transition-colors"
            >
              Try again
            </button>
          </div>
        )}

        {selectedTeam && !isLoading && !loadError && <BucketCanvas />}
      </main>

      <Toaster />
    </div>
  )
}

export default App
