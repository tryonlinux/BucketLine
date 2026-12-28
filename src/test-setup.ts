import { vi } from 'vitest'

// Mock the preload bridge so renderer tests don't need a real Electron process
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'linear', {
    value: {
      setApiKey: vi.fn(),
      clearApiKey: vi.fn(),
      restoreAuth: vi.fn(),
      validateKey: vi.fn(),
      getTeams: vi.fn(),
      getIssues: vi.fn(),
      updateIssueLabels: vi.fn(),
      createIssue: vi.fn(),
      createLabel: vi.fn(),
      getHiddenLabels: vi.fn(),
      setHiddenLabels: vi.fn(),
      getBucketPositions: vi.fn(),
      setBucketPositions: vi.fn(),
      getLastTeam: vi.fn(),
      setLastTeam: vi.fn(),
      getIssueDescription: vi.fn(),
      openExternal: vi.fn(),
    },
    writable: true,
  })
}
