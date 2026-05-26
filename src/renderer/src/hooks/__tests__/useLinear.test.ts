import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useLinear } from '../useLinear'
import { useAppStore } from '../../store/appStore'
import type { LinearIssue, LinearLabel, LinearTeam } from '../../../../preload/index.d'

const mockLabel = (id: string, name = `Label ${id}`): LinearLabel => ({ id, name, color: '#ff0000' })

const mockIssue = (id: string, labelIds: string[] = []): LinearIssue => ({
  id,
  identifier: `TMAS-${id}`,
  title: `Issue ${id}`,
  description: null,
  priority: 0,
  url: `https://linear.app/issue/${id}`,
  teamId: 'team-1',
  assigneeId: null,
  stateId: 'state-started',
  state: { id: 'state-started', name: 'In Progress', type: 'started', color: '#000' },
  labelIds,
  labels: labelIds.map((id) => mockLabel(id)),
  project: null,
})

const mockTeam = (): LinearTeam => ({ id: 'team-1', name: 'Test Team', key: 'TEST' })

beforeEach(() => {
  useAppStore.setState({
    isAuthenticated: true,
    selectedTeam: mockTeam(),
    issues: [],
    labels: [],
    isLoading: false,
    loadError: null,
    draftCards: [],
    lastRefreshTime: 0,
    filters: { hiddenStateTypes: ['completed', 'canceled'], hiddenLabelIds: [], priorities: [] },
  })
  vi.mocked(window.linear.getIssues).mockReset()
  vi.mocked(window.linear.updateIssueLabels).mockReset()
})

// ── loadIssues ─────────────────────────────────────────────────────────────────

describe('loadIssues', () => {
  it('calls getIssues with the given team id and state filter', async () => {
    vi.mocked(window.linear.getIssues).mockResolvedValue({
      data: { issues: [mockIssue('1')], labels: [mockLabel('l1')] },
    })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.loadIssues('team-1'))
    expect(window.linear.getIssues).toHaveBeenCalledWith('team-1', ['completed', 'canceled'])
  })

  it('stores issues and labels in the app store on success', async () => {
    const issues = [mockIssue('1'), mockIssue('2')]
    const labels = [mockLabel('l1')]
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues, labels } })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.loadIssues('team-1'))
    expect(useAppStore.getState().issues).toHaveLength(2)
    expect(useAppStore.getState().labels).toHaveLength(1)
    expect(useAppStore.getState().isLoading).toBe(false)
  })

  it('sets loadError on API failure', async () => {
    vi.mocked(window.linear.getIssues).mockResolvedValue({ error: 'network error' })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.loadIssues('team-1'))
    expect(useAppStore.getState().loadError).toBe('network error')
    expect(useAppStore.getState().isLoading).toBe(false)
  })

  it('uses fallback message when response has no error field but data is missing', async () => {
    vi.mocked(window.linear.getIssues).mockResolvedValue({})
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.loadIssues('team-1'))
    expect(useAppStore.getState().loadError).toBe('Failed to load issues')
  })
})

// ── addLabel ──────────────────────────────────────────────────────────────────

describe('addLabel', () => {
  it('optimistically adds label before the API call resolves', async () => {
    let resolveApi!: (v: Awaited<ReturnType<typeof window.linear.updateIssueLabels>>) => void
    vi.mocked(window.linear.updateIssueLabels).mockReturnValue(
      new Promise((r) => { resolveApi = r }) as ReturnType<typeof window.linear.updateIssueLabels>
    )
    useAppStore.setState({ issues: [mockIssue('1', [])] })
    const { result } = renderHook(() => useLinear())

    // Call addLabel directly — the optimistic store update is synchronous, so we
    // can assert on it immediately without wrapping in act().
    const pending = result.current.addLabel(mockIssue('1', []), mockLabel('l1'))
    expect(useAppStore.getState().issues[0].labelIds).toContain('l1')

    // Flush the pending API resolution so React can finish processing.
    await act(async () => {
      resolveApi({ data: { success: true, labelIds: ['l1'] } })
      await pending
    })
  })

  it('rolls back and returns error when API call fails', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ error: 'API error' })
    const issue = mockIssue('1', ['l0'])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())

    const ret = await act(() => result.current.addLabel(issue, mockLabel('l1')))
    expect(ret).toEqual({ error: 'API error' })
    // Labels should be rolled back to original
    expect(useAppStore.getState().issues[0].labelIds).not.toContain('l1')
  })

  it('calls updateIssueLabels with add=[labelId] and remove=[]', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ data: { success: true, labelIds: ['l1'] } })
    useAppStore.setState({ issues: [mockIssue('1', [])] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.addLabel(mockIssue('1', []), mockLabel('l1')))
    expect(window.linear.updateIssueLabels).toHaveBeenCalledWith('1', ['l1'], [])
  })
})

// ── removeLabel ───────────────────────────────────────────────────────────────

describe('removeLabel', () => {
  it('calls updateIssueLabels with add=[] and remove=[labelId]', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ data: { success: true, labelIds: [] } })
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.removeLabel(issue, 'l1'))
    expect(window.linear.updateIssueLabels).toHaveBeenCalledWith('1', [], ['l1'])
  })

  it('rolls back on API failure', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ error: 'failed' })
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.removeLabel(issue, 'l1'))
    expect(useAppStore.getState().issues[0].labelIds).toContain('l1')
  })
})

// ── moveToLabel ───────────────────────────────────────────────────────────────

describe('moveToLabel', () => {
  it('adds target label and removes source label optimistically', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ data: { success: true, labelIds: ['l2'] } })
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.moveToLabel(issue, mockLabel('l2'), 'l1'))
    const updated = useAppStore.getState().issues[0]
    expect(updated.labelIds).toContain('l2')
    expect(updated.labelIds).not.toContain('l1')
  })

  it('calls updateIssueLabels with correct add/remove arrays when source present', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ data: { success: true, labelIds: ['l2'] } })
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.moveToLabel(issue, mockLabel('l2'), 'l1'))
    expect(window.linear.updateIssueLabels).toHaveBeenCalledWith('1', ['l2'], ['l1'])
  })

  it('passes empty remove array when source is null (unlabeled bucket)', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ data: { success: true, labelIds: ['l2'] } })
    const issue = mockIssue('1', [])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.moveToLabel(issue, mockLabel('l2'), null))
    expect(window.linear.updateIssueLabels).toHaveBeenCalledWith('1', ['l2'], [])
  })

  it('rolls back on API failure', async () => {
    vi.mocked(window.linear.updateIssueLabels).mockResolvedValue({ error: 'move failed' })
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.moveToLabel(issue, mockLabel('l2'), 'l1'))
    const updated = useAppStore.getState().issues[0]
    expect(updated.labelIds).toContain('l1')
    expect(updated.labelIds).not.toContain('l2')
  })
})

// ── refresh ───────────────────────────────────────────────────────────────────

describe('refresh', () => {
  it('does nothing when no team is selected', async () => {
    useAppStore.setState({ selectedTeam: null })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.refresh())
    expect(window.linear.getIssues).not.toHaveBeenCalled()
  })

  it('silently returns when response has an error', async () => {
    vi.mocked(window.linear.getIssues).mockResolvedValue({ error: 'rate limited' })
    useAppStore.setState({ issues: [mockIssue('1')] })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.refresh())
    // Store unchanged — refresh errors are silent
    expect(useAppStore.getState().issues).toHaveLength(1)
  })

  it('merges updated fields from incoming issues onto existing ones', async () => {
    const existing = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [existing] })
    const updated = { ...mockIssue('1', ['l1']), title: 'Updated Title' }
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues: [updated], labels: [] } })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.refresh())
    expect(useAppStore.getState().issues[0].title).toBe('Updated Title')
  })

  it('includes brand-new issues from the API that were not previously in the store', async () => {
    useAppStore.setState({ issues: [] })
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues: [mockIssue('brand-new')], labels: [] } })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.refresh())
    expect(useAppStore.getState().issues.some((i) => i.id === 'brand-new')).toBe(true)
  })

  it('preserves issues that are no longer in the API response but referenced by a draft', async () => {
    const staleIssue = mockIssue('stale')
    useAppStore.setState({
      issues: [staleIssue],
      draftCards: [{ id: 'draft-1', sourceIssueId: 'stale', issue: staleIssue }],
    })
    // API response has no issues at all
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues: [], labels: [] } })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.refresh())
    expect(useAppStore.getState().issues.some((i) => i.id === 'stale')).toBe(true)
  })

  it('does not preserve issues that are absent from API response and not referenced by drafts', async () => {
    useAppStore.setState({ issues: [mockIssue('gone')], draftCards: [] })
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues: [], labels: [] } })
    const { result } = renderHook(() => useLinear())
    await act(() => result.current.refresh())
    expect(useAppStore.getState().issues.some((i) => i.id === 'gone')).toBe(false)
  })
})

// ── setDragging ───────────────────────────────────────────────────────────────

describe('setDragging', () => {
  it('defers refresh while dragging and executes it when dragging ends', async () => {
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues: [], labels: [] } })
    const { result } = renderHook(() => useLinear())

    act(() => result.current.setDragging(true))
    // Trigger a refresh while dragging — should be pending, not immediate
    await act(() => result.current.refresh())
    expect(window.linear.getIssues).not.toHaveBeenCalled()

    // Stop dragging — pending refresh should fire
    await act(() => result.current.setDragging(false))
    expect(window.linear.getIssues).toHaveBeenCalledTimes(1)
  })

  it('does not trigger a refresh when dragging stops with no pending refresh', async () => {
    vi.mocked(window.linear.getIssues).mockResolvedValue({ data: { issues: [], labels: [] } })
    const { result } = renderHook(() => useLinear())
    act(() => result.current.setDragging(true))
    await act(() => result.current.setDragging(false))
    expect(window.linear.getIssues).not.toHaveBeenCalled()
  })
})
