import { useState } from 'react'
import { useAppStore } from '../store/appStore'

export function ApiKeySetup() {
  const [key, setKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const setAuth = useAppStore((s) => s.setAuth)

  async function handleConnect() {
    const trimmed = key.trim()
    if (!trimmed) return
    setLoading(true)
    setError(null)

    const result = await window.linear.validateKey(trimmed)
    if (result.error || !result.data) {
      setError('Invalid API key — check linear.app/settings/api')
      setLoading(false)
      return
    }

    try {
      await window.linear.setApiKey(trimmed)
    } catch {
      setError('Failed to save API key securely. Please try again.')
      setLoading(false)
      return
    }
    setAuth()
    setLoading(false)
  }

  function openLinearSettings() {
    window.open('https://linear.app/settings/api')
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        {/* Logo / title */}
        <div className="text-center mb-10">
          <div className="text-4xl mb-3">🪣</div>
          <h1 className="text-2xl font-semibold text-gray-100">Linear Buckets</h1>
          <p className="text-gray-400 mt-1 text-sm">
            Connect your Linear workspace to get started
          </p>
        </div>

        {/* Card */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              API Key
            </label>
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
              placeholder="lin_api_xxxxxxxxxxxx"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-gray-100 placeholder-gray-600 text-sm focus:outline-none focus:ring-2 focus:ring-accent-500 focus:border-transparent"
              autoFocus
            />
            {error && (
              <p className="mt-2 text-sm text-red-400">{error}</p>
            )}
          </div>

          <button
            onClick={handleConnect}
            disabled={loading || !key.trim()}
            className="w-full bg-accent-600 hover:bg-accent-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium rounded-lg py-2.5 text-sm transition-colors"
          >
            {loading ? 'Connecting…' : 'Connect'}
          </button>

          <button
            onClick={openLinearSettings}
            className="w-full text-center text-sm text-gray-500 hover:text-gray-300 transition-colors"
          >
            Get your API key at linear.app/settings/api →
          </button>
        </div>
      </div>
    </div>
  )
}
