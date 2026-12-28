// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

// vi.hoisted ensures these are accessible inside vi.mock factory closures,
// because mock factories are hoisted above module-level variable declarations.
const mockStore = vi.hoisted(() => ({} as Record<string, unknown>))
const ipcHandlers = vi.hoisted(() => ({} as Record<string, (...args: unknown[]) => unknown>))

const mockTeamObj = vi.hoisted(() => ({
  issues: vi.fn().mockResolvedValue({ nodes: [] }),
  labels: vi.fn().mockResolvedValue({ nodes: [] }),
  states: vi.fn().mockResolvedValue({ nodes: [] }),
}))

const mockLinearClient = vi.hoisted(() => ({
  viewer: Promise.resolve({ id: 'user-1', name: 'Test User', email: 'test@example.com' }),
  teams: vi.fn().mockResolvedValue({ nodes: [] }),
  team: vi.fn().mockResolvedValue(null),
  issue: vi.fn().mockResolvedValue({ description: null, labelIds: [] }),
  updateIssue: vi.fn().mockResolvedValue({}),
  createIssue: vi.fn().mockResolvedValue({
    issue: Promise.resolve({ id: 'issue-new', identifier: 'TMAS-99', url: 'https://linear.app/issue/new' }),
  }),
  project: vi.fn(),
  createIssueLabel: vi.fn(),
}))

// ── Electron mocks ─────────────────────────────────────────────────────────────

vi.mock('electron-store', () => ({
  default: class MockStore {
    get(key: string, def: unknown = undefined): unknown {
      return key in mockStore ? mockStore[key] : def
    }
    set(key: string, value: unknown): void { mockStore[key] = value }
    delete(key: string): void { delete mockStore[key] }
  },
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
      ipcHandlers[channel] = handler
    },
  },
  shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(false),
    encryptString: vi.fn((s: string) => Buffer.from(s)),
    decryptString: vi.fn((b: Buffer) => b.toString()),
  },
}))

// Use a regular function (not arrow) — arrow functions can't be called with `new`.
vi.mock('@linear/sdk', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  LinearClient: vi.fn(function (this: any) { return mockLinearClient }),
}))

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { registerIpcHandlers } from '../ipc'
import { shell, safeStorage } from 'electron'
import { LinearClient } from '@linear/sdk'

const MOCK_VIEWER = { id: 'user-1', name: 'Test User', email: 'test@example.com' }
const MOCK_TEAM_NODES = [{ id: 'team-1', name: 'Test Team', key: 'TEST' }]
const MOCK_ISSUE_NODES = [{
  id: 'issue-1', identifier: 'TMAS-1', title: 'Test Issue', description: null,
  priority: 0, url: 'https://linear.app/issue/1', teamId: 'team-1',
  assigneeId: null, stateId: 'state-1', labelIds: ['label-1'], projectId: null,
}]
const MOCK_LABEL_NODES = [{ id: 'label-1', name: 'Bug', color: '#ff0000' }]
const MOCK_STATE_NODES = [{ id: 'state-1', name: 'In Progress', type: 'started', color: '#000' }]

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  for (const k of Object.keys(mockStore)) delete mockStore[k]
  for (const k of Object.keys(ipcHandlers)) delete ipcHandlers[k]

  vi.clearAllMocks()

  // vi.clearAllMocks() only clears call history, NOT implementations. Reset
  // safeStorage explicitly so tests that override it don't bleed into others.
  vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(false)
  vi.mocked(safeStorage.encryptString).mockImplementation((s: string) => Buffer.from(s))
  vi.mocked(safeStorage.decryptString).mockImplementation((b: Buffer) => b.toString())

  // Re-configure shared mocks after clearAllMocks wipes call history
  mockLinearClient.viewer = Promise.resolve(MOCK_VIEWER)
  mockLinearClient.teams.mockResolvedValue({ nodes: MOCK_TEAM_NODES })
  mockLinearClient.team.mockResolvedValue(mockTeamObj)
  mockLinearClient.issue.mockResolvedValue({ description: 'desc', labelIds: ['label-1'] })
  mockLinearClient.updateIssue.mockResolvedValue({})
  mockLinearClient.createIssue.mockResolvedValue({
    issue: Promise.resolve({ id: 'issue-new', identifier: 'TMAS-99', url: 'https://linear.app/issue/new' }),
  })

  mockTeamObj.issues.mockResolvedValue({ nodes: MOCK_ISSUE_NODES })
  mockTeamObj.labels.mockResolvedValue({ nodes: MOCK_LABEL_NODES })
  mockTeamObj.states.mockResolvedValue({ nodes: MOCK_STATE_NODES })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(LinearClient).mockImplementation(function() { return mockLinearClient } as any)
  // Re-attach openExternal mock
  vi.mocked(shell.openExternal).mockResolvedValue(undefined)

  registerIpcHandlers()
})

// Convenience: call a handler by channel name, skipping the _event arg
function call(channel: string, ...args: unknown[]) {
  return ipcHandlers[channel](null, ...args)
}

// ── API key storage ────────────────────────────────────────────────────────────

describe('linear:setApiKey / linear:clearApiKey', () => {
  it('stores the key as plaintext and clears it', async () => {
    await call('linear:setApiKey', 'my-key')
    expect(mockStore['apiKey']).toBe('my-key')
    expect(mockStore['apiKeyEncrypted']).toBe(false)
    await call('linear:clearApiKey')
    expect(mockStore['apiKey']).toBeUndefined()
    expect(mockStore['apiKeyEncrypted']).toBeUndefined()
  })

  it('stores the key as encrypted base64 when safeStorage is available', async () => {
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
    vi.mocked(safeStorage.encryptString).mockImplementation((s) => Buffer.from(s + '-enc'))

    await call('linear:setApiKey', 'secret')
    expect(mockStore['apiKeyEncrypted']).toBe(true)
    expect(mockStore['apiKey']).toBe(Buffer.from('secret-enc').toString('base64'))
  })
})

// ── restoreAuth ───────────────────────────────────────────────────────────────

describe('linear:restoreAuth', () => {
  it('returns false when no key is stored', async () => {
    expect(await call('linear:restoreAuth')).toBe(false)
  })

  it('returns true when a plaintext key is stored and viewer resolves', async () => {
    await call('linear:setApiKey', 'valid-key')
    expect(await call('linear:restoreAuth')).toBe(true)
  })

  it('returns true when an encrypted key decrypts and viewer resolves', async () => {
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
    vi.mocked(safeStorage.encryptString).mockImplementation((s) => Buffer.from(s + '-enc'))
    vi.mocked(safeStorage.decryptString).mockImplementation((b) => b.toString().replace('-enc', ''))
    await call('linear:setApiKey', 'secret')
    expect(await call('linear:restoreAuth')).toBe(true)
  })

  it('returns false when decryption throws (corrupt stored key)', async () => {
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
    vi.mocked(safeStorage.decryptString).mockImplementation(() => { throw new Error('decrypt failed') })
    mockStore['apiKey'] = Buffer.from('corrupt').toString('base64')
    mockStore['apiKeyEncrypted'] = true
    expect(await call('linear:restoreAuth')).toBe(false)
  })

  it('returns false when viewer rejects (invalid key)', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(LinearClient).mockImplementationOnce(function() {
      return { ...mockLinearClient, viewer: Promise.reject(new Error('Invalid key')) }
    } as any)
    await call('linear:setApiKey', 'bad-key')
    expect(await call('linear:restoreAuth')).toBe(false)
  })
})

// ── validateKey ───────────────────────────────────────────────────────────────

describe('linear:validateKey', () => {
  it('returns viewer data on success', async () => {
    const result = await call('linear:validateKey', 'valid-key') as { data: typeof MOCK_VIEWER }
    expect(result.data).toMatchObject({ id: 'user-1', name: 'Test User' })
  })

  it('returns error when viewer rejects', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(LinearClient).mockImplementationOnce(function() {
      return { ...mockLinearClient, viewer: Promise.reject(new Error('Invalid API key')) }
    } as any)
    const result = await call('linear:validateKey', 'bad-key') as { error: string }
    expect(result.error).toBe('Invalid API key')
  })
})

// ── getTeams ──────────────────────────────────────────────────────────────────

describe('linear:getTeams', () => {
  it('returns team list on success', async () => {
    await call('linear:setApiKey', 'key')
    const result = await call('linear:getTeams') as { data: typeof MOCK_TEAM_NODES }
    expect(result.data).toEqual([{ id: 'team-1', name: 'Test Team', key: 'TEST' }])
  })

  it('returns error when no key configured', async () => {
    const result = await call('linear:getTeams') as { error: string }
    expect(result.error).toBe('No API key configured')
  })
})

// ── getIssues ─────────────────────────────────────────────────────────────────

describe('linear:getIssues', () => {
  it('fetches issues and labels for a team', async () => {
    await call('linear:setApiKey', 'key')
    const result = await call('linear:getIssues', 'team-1', []) as { data: { issues: unknown[]; labels: unknown[] } }
    expect(result.data.issues).toHaveLength(1)
    expect(result.data.labels).toHaveLength(1)
    expect((result.data.issues[0] as { title: string }).title).toBe('Test Issue')
  })

  it('maps null teamId and stateId correctly for issues missing those fields', async () => {
    await call('linear:setApiKey', 'key')
    mockTeamObj.issues.mockResolvedValueOnce({
      nodes: [{ ...MOCK_ISSUE_NODES[0], teamId: null, assigneeId: null, stateId: null }],
    })
    const result = await call('linear:getIssues', 'team-1', []) as {
      data: { issues: { teamId: string | null; stateId: string | null; state: unknown }[] }
    }
    expect(result.data.issues[0].teamId).toBeNull()
    expect(result.data.issues[0].stateId).toBeNull()
    expect(result.data.issues[0].state).toBeNull()
  })

  it('sets state to null when stateId is not found in the states map', async () => {
    await call('linear:setApiKey', 'key')
    mockTeamObj.issues.mockResolvedValueOnce({
      nodes: [{ ...MOCK_ISSUE_NODES[0], stateId: 'unknown-state' }],
    })
    // statesResult does not include 'unknown-state'
    mockTeamObj.states.mockResolvedValueOnce({ nodes: [] })
    const result = await call('linear:getIssues', 'team-1', []) as {
      data: { issues: { state: unknown }[] }
    }
    expect(result.data.issues[0].state).toBeNull()
  })

  it('passes excludeStateTypes filter to the issues query', async () => {
    await call('linear:setApiKey', 'key')
    await call('linear:getIssues', 'team-1', ['completed', 'canceled'])
    expect(mockTeamObj.issues).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { state: { type: { nin: ['completed', 'canceled'] } } } })
    )
  })

  it('passes no filter when excludeStateTypes is empty', async () => {
    await call('linear:setApiKey', 'key')
    await call('linear:getIssues', 'team-1', [])
    expect(mockTeamObj.issues).toHaveBeenCalledWith(
      expect.objectContaining({ filter: undefined })
    )
  })

  it('resolves project data for issues that have a projectId', async () => {
    await call('linear:setApiKey', 'key')
    mockTeamObj.issues.mockResolvedValueOnce({
      nodes: [{ ...MOCK_ISSUE_NODES[0], projectId: 'proj-1' }],
    })
    mockLinearClient.project.mockResolvedValueOnce({ id: 'proj-1', name: 'My Project', color: '#abc' })
    const result = await call('linear:getIssues', 'team-1', []) as { data: { issues: { project: { name: string } | null }[] } }
    expect(result.data.issues[0].project?.name).toBe('My Project')
  })

  it('silently drops a project when its fetch is rejected', async () => {
    await call('linear:setApiKey', 'key')
    mockTeamObj.issues.mockResolvedValueOnce({
      nodes: [
        { ...MOCK_ISSUE_NODES[0], id: 'i1', projectId: 'proj-ok' },
        { ...MOCK_ISSUE_NODES[0], id: 'i2', projectId: 'proj-fail' },
      ],
    })
    mockLinearClient.project
      .mockResolvedValueOnce({ id: 'proj-ok', name: 'OK Project', color: null })
      .mockRejectedValueOnce(new Error('not found'))
    const result = await call('linear:getIssues', 'team-1', []) as { data: { issues: { id: string; project: unknown }[] } }
    const byId = Object.fromEntries(result.data.issues.map((i) => [i.id, i]))
    expect(byId['i1'].project).toMatchObject({ name: 'OK Project' })
    expect(byId['i2'].project).toBeNull()
  })

  it('returns error when the team fetch throws', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.team.mockRejectedValueOnce(new Error('team not found'))
    const result = await call('linear:getIssues', 'team-1', []) as { error: string }
    expect(result.error).toBe('team not found')
  })
})

// ── getIssueDescription ───────────────────────────────────────────────────────

describe('linear:getIssueDescription', () => {
  it('returns the issue description', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.issue.mockResolvedValueOnce({ description: 'Some details', labelIds: [] })
    const result = await call('linear:getIssueDescription', 'issue-1') as { data: { description: string | null } }
    expect(result.data.description).toBe('Some details')
  })

  it('returns null when description is absent', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.issue.mockResolvedValueOnce({ description: undefined, labelIds: [] })
    const result = await call('linear:getIssueDescription', 'issue-1') as { data: { description: string | null } }
    expect(result.data.description).toBeNull()
  })

  it('returns error when fetch fails', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.issue.mockRejectedValueOnce(new Error('not found'))
    const result = await call('linear:getIssueDescription', 'issue-1') as { error: string }
    expect(result.error).toBe('not found')
  })
})

// ── updateIssueLabels ─────────────────────────────────────────────────────────

describe('linear:updateIssueLabels', () => {
  it('merges live label ids with add/remove and calls updateIssue', async () => {
    await call('linear:setApiKey', 'key')
    // issue mock returns labelIds: ['label-1']; add label-2, remove label-1
    const result = await call('linear:updateIssueLabels', 'issue-1', ['label-2'], ['label-1']) as { data: { labelIds: string[] } }
    expect(mockLinearClient.updateIssue).toHaveBeenCalledWith('issue-1', { labelIds: ['label-2'] })
    expect(result.data.labelIds).toEqual(['label-2'])
  })

  it('returns error on failure', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.updateIssue.mockRejectedValueOnce(new Error('update failed'))
    const result = await call('linear:updateIssueLabels', 'issue-1', [], []) as { error: string }
    expect(result.error).toBe('update failed')
  })
})

// ── createIssue ───────────────────────────────────────────────────────────────

describe('linear:createIssue', () => {
  it('returns new issue id and identifier', async () => {
    await call('linear:setApiKey', 'key')
    const result = await call('linear:createIssue', { teamId: 'team-1', title: 'New issue' }) as { data: { id: string; identifier: string } }
    expect(result.data.id).toBe('issue-new')
    expect(result.data.identifier).toBe('TMAS-99')
  })

  it('returns error when issue is null', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.createIssue.mockResolvedValueOnce({ issue: Promise.resolve(null) })
    const result = await call('linear:createIssue', { teamId: 'team-1', title: 'Bad issue' }) as { error: string }
    expect(result.error).toBe('Issue creation returned no issue')
  })

  it('returns error when createIssue throws', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.createIssue.mockRejectedValueOnce(new Error('quota exceeded'))
    const result = await call('linear:createIssue', { teamId: 'team-1', title: 'Throws' }) as { error: string }
    expect(result.error).toBe('quota exceeded')
  })
})

// ── createLabel ───────────────────────────────────────────────────────────────

describe('linear:createLabel', () => {
  const TEAM_ID = '00000000-0000-0000-0000-000000000001'

  it('creates a team label with the chosen color and returns it', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.createIssueLabel.mockResolvedValueOnce({
      issueLabel: Promise.resolve({ id: 'label-new', name: 'Ready', color: '#4cb782' }),
    })
    const input = { teamId: TEAM_ID, name: 'Ready', color: '#4cb782' }
    const result = await call('linear:createLabel', input)
    expect(mockLinearClient.createIssueLabel).toHaveBeenCalledWith(input)
    expect(result).toEqual({ data: { id: 'label-new', name: 'Ready', color: '#4cb782' } })
  })

  it('forwards only teamId, name and color, dropping extra fields', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.createIssueLabel.mockResolvedValueOnce({
      issueLabel: Promise.resolve({ id: 'label-new', name: 'Ready', color: '#4cb782' }),
    })
    await call('linear:createLabel', { teamId: TEAM_ID, name: 'Ready', color: '#4cb782', isGroup: true, parentId: 'x' })
    expect(mockLinearClient.createIssueLabel).toHaveBeenCalledWith({ teamId: TEAM_ID, name: 'Ready', color: '#4cb782' })
  })

  it('rejects a missing or invalid teamId without calling Linear', async () => {
    await call('linear:setApiKey', 'key')
    expect(await call('linear:createLabel', { name: 'Ready', color: '#4cb782' })).toEqual({ error: 'Invalid label input' })
    expect(await call('linear:createLabel', { teamId: 'team-1', name: 'Ready', color: '#4cb782' })).toEqual({ error: 'Invalid label input' })
    expect(await call('linear:createLabel', { teamId: TEAM_ID, name: '  ', color: '#4cb782' })).toEqual({ error: 'Invalid label input' })
    expect(mockLinearClient.createIssueLabel).not.toHaveBeenCalled()
  })

  it('returns an error when Linear returns no label', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.createIssueLabel.mockResolvedValueOnce({ issueLabel: Promise.resolve(undefined) })
    const result = await call('linear:createLabel', { teamId: TEAM_ID, name: 'Ready', color: '#4cb782' })
    expect(result).toEqual({ error: 'Label creation returned no label' })
  })

  it('returns the Linear error message when creation fails', async () => {
    await call('linear:setApiKey', 'key')
    mockLinearClient.createIssueLabel.mockRejectedValueOnce(new Error('duplicate label name'))
    const result = await call('linear:createLabel', { teamId: TEAM_ID, name: 'Bug', color: '#eb5757' })
    expect(result).toEqual({ error: 'duplicate label name' })
  })
})

// ── getBucketPositions / setBucketPositions ───────────────────────────────────

describe('bucket positions', () => {
  const VALID_TEAM_ID = '00000000-0000-0000-0000-000000000001'

  it('returns empty object when no positions stored', async () => {
    expect(await call('linear:getBucketPositions', VALID_TEAM_ID)).toEqual({})
  })

  it('stores and retrieves positions', async () => {
    const positions = { unlabeled: { x: 10, y: 20 } }
    await call('linear:setBucketPositions', VALID_TEAM_ID, positions)
    expect(await call('linear:getBucketPositions', VALID_TEAM_ID)).toEqual(positions)
  })

  it('rejects non-UUID team IDs for set and stores nothing', async () => {
    await call('linear:setBucketPositions', '../escape', { x: { x: 0, y: 0 } })
    expect(Object.keys(mockStore).some((k) => k.includes('escape'))).toBe(false)
  })

  it('rejects non-UUID team IDs for get and returns empty object', async () => {
    expect(await call('linear:getBucketPositions', '../escape')).toEqual({})
  })
})

// ── getHiddenLabels / setHiddenLabels ─────────────────────────────────────────

describe('hidden labels', () => {
  const TEAM_A = '00000000-0000-0000-0000-00000000000a'
  const TEAM_B = '00000000-0000-0000-0000-00000000000b'
  const LABEL = '00000000-0000-0000-0000-0000000000c1'

  it('remembers hidden labels separately for each team', async () => {
    await call('linear:setHiddenLabels', TEAM_A, [LABEL])
    expect(await call('linear:getHiddenLabels', TEAM_A)).toEqual([LABEL])
    expect(await call('linear:getHiddenLabels', TEAM_B)).toEqual([])
  })

  it('rejects non-UUID team or label IDs and stores nothing', async () => {
    await call('linear:setHiddenLabels', '../escape', [LABEL])
    await call('linear:setHiddenLabels', TEAM_A, ['not-a-uuid'])
    await call('linear:setHiddenLabels', TEAM_A, LABEL)
    expect(Object.keys(mockStore)).toEqual([])
  })

  it('returns no hidden labels for a non-UUID team ID', async () => {
    await call('linear:setHiddenLabels', TEAM_A, [LABEL])
    expect(await call('linear:getHiddenLabels', '../escape')).toEqual([])
  })
})

// ── getLastTeam / setLastTeam ─────────────────────────────────────────────────

describe('last team', () => {
  const VALID_TEAM_ID = '00000000-0000-0000-0000-000000000001'

  it('returns null when no team stored', async () => {
    expect(await call('linear:getLastTeam')).toBeNull()
  })

  it('stores and retrieves last team', async () => {
    await call('linear:setLastTeam', VALID_TEAM_ID)
    expect(await call('linear:getLastTeam')).toBe(VALID_TEAM_ID)
  })

  it('rejects non-UUID team IDs', async () => {
    await call('linear:setLastTeam', 'not-a-uuid')
    expect(await call('linear:getLastTeam')).toBeNull()
  })
})

// ── openExternal ──────────────────────────────────────────────────────────────

describe('linear:openExternal', () => {
  it('opens https URLs', async () => {
    await call('linear:openExternal', 'https://linear.app/issue/1')
    expect(shell.openExternal).toHaveBeenCalledWith('https://linear.app/issue/1')
  })

  it('opens http URLs', async () => {
    await call('linear:openExternal', 'http://localhost:3000')
    expect(shell.openExternal).toHaveBeenCalledWith('http://localhost:3000')
  })

  it('does not open non-http URLs', async () => {
    await call('linear:openExternal', 'file:///etc/passwd')
    expect(shell.openExternal).not.toHaveBeenCalled()
  })

  it('silently ignores invalid URLs', async () => {
    await expect(call('linear:openExternal', 'not a url')).resolves.toBeUndefined()
    expect(shell.openExternal).not.toHaveBeenCalled()
  })
})
