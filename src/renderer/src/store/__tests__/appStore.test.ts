import { beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '../appStore'
import type { LinearIssue, LinearLabel, LinearTeam } from '../../../../preload/index.d'

const mockLabel = (id: string, name = `Label ${id}`): LinearLabel => ({
  id, name, color: '#ff0000',
})

const mockIssue = (id: string, labelIds: string[] = [], stateType = 'started', priority = 0): LinearIssue => ({
  id,
  identifier: `TMAS-${id}`,
  title: `Issue ${id}`,
  description: null,
  priority,
  url: `https://linear.app/issue/${id}`,
  teamId: 'team-1',
  assigneeId: null,
  stateId: `state-${stateType}`,
  state: { id: `state-${stateType}`, name: stateType, type: stateType, color: '#000' },
  labelIds,
  labels: labelIds.map((lid) => mockLabel(lid)),
  project: null,
})

const mockTeam = (): LinearTeam => ({ id: 'team-1', name: 'Test Team', key: 'TEST' })

beforeEach(() => {
  useAppStore.setState({
    isAuthenticated: false,
    selectedTeam: null,
    issues: [],
    labels: [],
    isLoading: false,
    loadError: null,
    draftCards: [],
    lastRefreshTime: 0,
    filters: { hiddenStateTypes: ['completed', 'canceled'], hiddenLabelIds: [], priorities: [] },
  })
})

// ── Auth ──────────────────────────────────────────────────────────────────────

describe('auth', () => {
  it('is not authenticated after state reset', () => {
    expect(useAppStore.getState().isAuthenticated).toBe(false)
  })

  it('setAuth marks as authenticated', () => {
    useAppStore.getState().setAuth()
    expect(useAppStore.getState().isAuthenticated).toBe(true)
  })

  it('clearAuth resets to unauthenticated', () => {
    useAppStore.getState().setAuth()
    useAppStore.getState().clearAuth()
    expect(useAppStore.getState().isAuthenticated).toBe(false)
  })
})

// ── Team selection ────────────────────────────────────────────────────────────

describe('setSelectedTeam', () => {
  it('sets the team and clears issues, labels, and loadError', () => {
    useAppStore.setState({ issues: [mockIssue('1')], labels: [mockLabel('l1')], loadError: 'old error' })
    useAppStore.getState().setSelectedTeam(mockTeam())
    const { selectedTeam, issues, labels, loadError } = useAppStore.getState()
    expect(selectedTeam?.id).toBe('team-1')
    expect(issues).toHaveLength(0)
    expect(labels).toHaveLength(0)
    expect(loadError).toBeNull()
  })

  it('resets filters to defaults when team changes', () => {
    useAppStore.setState({ filters: { hiddenStateTypes: [], hiddenLabelIds: ['l1'], priorities: [1] } })
    useAppStore.getState().setSelectedTeam(mockTeam())
    const { filters } = useAppStore.getState()
    expect(filters.hiddenStateTypes).toEqual(['completed', 'canceled'])
    expect(filters.hiddenLabelIds).toEqual([])
    expect(filters.priorities).toEqual([])
  })
})

// ── Issues data ───────────────────────────────────────────────────────────────

describe('setIssuesData', () => {
  it('stores issues and labels and clears loading state', () => {
    useAppStore.setState({ isLoading: true })
    const issues = [mockIssue('1'), mockIssue('2')]
    const labels = [mockLabel('l1')]
    useAppStore.getState().setIssuesData(issues, labels)
    const state = useAppStore.getState()
    expect(state.issues).toHaveLength(2)
    expect(state.labels).toHaveLength(1)
    expect(state.isLoading).toBe(false)
    expect(state.loadError).toBeNull()
  })
})

describe('setLoadError', () => {
  it('stores the error and clears loading state', () => {
    useAppStore.setState({ isLoading: true })
    useAppStore.getState().setLoadError('network error')
    expect(useAppStore.getState().loadError).toBe('network error')
    expect(useAppStore.getState().isLoading).toBe(false)
  })
})

// ── Optimistic label mutations ────────────────────────────────────────────────

describe('addTeamLabel', () => {
  it('appends a newly created label so it shows up as a bucket, keeping existing labels', () => {
    useAppStore.getState().setIssuesData([mockIssue('1', ['a'])], [mockLabel('a')])
    useAppStore.getState().addTeamLabel(mockLabel('b', 'Ready'))
    const { labels, issues } = useAppStore.getState()
    expect(labels.map((l) => l.id)).toEqual(['a', 'b'])
    expect(useAppStore.getState().getIssuesForLabel('b')).toEqual([])
    expect(issues).toHaveLength(1)
  })
})

describe('addLabelToIssue', () => {
  it('appends the label to the issue', () => {
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    useAppStore.getState().addLabelToIssue('1', mockLabel('l2'))
    const updated = useAppStore.getState().issues.find((i) => i.id === '1')!
    expect(updated.labelIds).toContain('l2')
    expect(updated.labels.map((l) => l.id)).toContain('l2')
  })

  it('does not add a duplicate label', () => {
    const issue = mockIssue('1', ['l1'])
    useAppStore.setState({ issues: [issue] })
    useAppStore.getState().addLabelToIssue('1', mockLabel('l1'))
    const updated = useAppStore.getState().issues.find((i) => i.id === '1')!
    expect(updated.labelIds.filter((id) => id === 'l1')).toHaveLength(1)
  })

  it('updates matching draft cards too', () => {
    const issue = mockIssue('1', [])
    useAppStore.setState({
      issues: [issue],
      draftCards: [{ id: 'draft-1', sourceIssueId: '1', issue }],
    })
    useAppStore.getState().addLabelToIssue('1', mockLabel('l1'))
    const draft = useAppStore.getState().draftCards[0]
    expect(draft.issue.labelIds).toContain('l1')
  })

  it('leaves other issues and unrelated draft cards unchanged', () => {
    const issue1 = mockIssue('1', [])
    const issue2 = mockIssue('2', [])
    const unrelatedDraft = { id: 'draft-x', sourceIssueId: '2', issue: issue2 }
    useAppStore.setState({
      issues: [issue1, issue2],
      draftCards: [unrelatedDraft],
    })
    useAppStore.getState().addLabelToIssue('1', mockLabel('l1'))
    expect(useAppStore.getState().issues.find((i) => i.id === '2')!.labelIds).toHaveLength(0)
    expect(useAppStore.getState().draftCards[0].issue.labelIds).toHaveLength(0)
  })
})

describe('removeLabelFromIssue', () => {
  it('removes the label from the issue', () => {
    const issue = mockIssue('1', ['l1', 'l2'])
    useAppStore.setState({ issues: [issue] })
    useAppStore.getState().removeLabelFromIssue('1', 'l1')
    const updated = useAppStore.getState().issues.find((i) => i.id === '1')!
    expect(updated.labelIds).not.toContain('l1')
    expect(updated.labels.map((l) => l.id)).not.toContain('l1')
    expect(updated.labelIds).toContain('l2')
  })

  it('syncs matching draft cards', () => {
    const issue = mockIssue('1', ['l1', 'l2'])
    useAppStore.setState({
      issues: [issue],
      draftCards: [{ id: 'draft-1', sourceIssueId: '1', issue }],
    })
    useAppStore.getState().removeLabelFromIssue('1', 'l1')
    const draft = useAppStore.getState().draftCards[0]
    expect(draft.issue.labelIds).not.toContain('l1')
    expect(draft.issue.labelIds).toContain('l2')
  })

  it('leaves other issues and unrelated draft cards unchanged', () => {
    const issue1 = mockIssue('1', ['l1'])
    const issue2 = mockIssue('2', ['l1'])
    const unrelatedDraft = { id: 'draft-x', sourceIssueId: '2', issue: issue2 }
    useAppStore.setState({ issues: [issue1, issue2], draftCards: [unrelatedDraft] })
    useAppStore.getState().removeLabelFromIssue('1', 'l1')
    expect(useAppStore.getState().issues.find((i) => i.id === '2')!.labelIds).toContain('l1')
    expect(useAppStore.getState().draftCards[0].issue.labelIds).toContain('l1')
  })

  it('is a no-op when the issueId is not in the store', () => {
    const draft = { id: 'draft-1', sourceIssueId: '1', issue: mockIssue('1', ['l1']) }
    useAppStore.setState({ issues: [], draftCards: [draft] })
    useAppStore.getState().removeLabelFromIssue('nonexistent', 'l1')
    expect(useAppStore.getState().draftCards).toHaveLength(1)
  })
})

describe('rollbackIssueLabelChange', () => {
  it('restores previous labels', () => {
    const original = [mockLabel('l1'), mockLabel('l2')]
    const issue = mockIssue('1', ['l3'])
    useAppStore.setState({ issues: [issue] })
    useAppStore.getState().rollbackIssueLabelChange('1', original)
    const rolled = useAppStore.getState().issues.find((i) => i.id === '1')!
    expect(rolled.labelIds).toEqual(['l1', 'l2'])
    expect(rolled.labels).toEqual(original)
  })

  it('syncs matching draft cards on rollback', () => {
    const original = [mockLabel('l1')]
    const issue = mockIssue('1', ['l2'])
    useAppStore.setState({
      issues: [issue],
      draftCards: [{ id: 'draft-1', sourceIssueId: '1', issue }],
    })
    useAppStore.getState().rollbackIssueLabelChange('1', original)
    const draft = useAppStore.getState().draftCards[0]
    expect(draft.issue.labelIds).toEqual(['l1'])
  })

  it('leaves other issues and unrelated draft cards unchanged', () => {
    const original = [mockLabel('l0')]
    const issue1 = mockIssue('1', ['l2'])
    const issue2 = mockIssue('2', ['l2'])
    const unrelatedDraft = { id: 'draft-x', sourceIssueId: '2', issue: issue2 }
    useAppStore.setState({ issues: [issue1, issue2], draftCards: [unrelatedDraft] })
    useAppStore.getState().rollbackIssueLabelChange('1', original)
    expect(useAppStore.getState().issues.find((i) => i.id === '2')!.labelIds).toEqual(['l2'])
    expect(useAppStore.getState().draftCards[0].issue.labelIds).toEqual(['l2'])
  })

  it('is a no-op when the issueId is not in the store', () => {
    const draft = { id: 'draft-1', sourceIssueId: '1', issue: mockIssue('1', ['l1']) }
    useAppStore.setState({ issues: [], draftCards: [draft] })
    useAppStore.getState().rollbackIssueLabelChange('nonexistent', [])
    expect(useAppStore.getState().draftCards).toHaveLength(1)
  })
})

// ── Draft cards ───────────────────────────────────────────────────────────────

describe('draft cards', () => {
  it('addDraftCard appends a draft', () => {
    const issue = mockIssue('1')
    useAppStore.getState().addDraftCard({ id: 'draft-1', sourceIssueId: '1', issue })
    expect(useAppStore.getState().draftCards).toHaveLength(1)
    expect(useAppStore.getState().draftCards[0].id).toBe('draft-1')
  })

  it('removeDraftCard removes by id', () => {
    const issue = mockIssue('1')
    useAppStore.setState({
      draftCards: [
        { id: 'draft-1', sourceIssueId: '1', issue },
        { id: 'draft-2', sourceIssueId: '1', issue },
      ],
    })
    useAppStore.getState().removeDraftCard('draft-1')
    const drafts = useAppStore.getState().draftCards
    expect(drafts).toHaveLength(1)
    expect(drafts[0].id).toBe('draft-2')
  })
})

// ── Filters ───────────────────────────────────────────────────────────────────

describe('filters', () => {
  it('setFilters merges partial updates', () => {
    useAppStore.getState().setFilters({ priorities: [1, 2] })
    const { filters } = useAppStore.getState()
    expect(filters.priorities).toEqual([1, 2])
    expect(filters.hiddenStateTypes).toEqual(['completed', 'canceled']) // unchanged
  })

  it('clearFilters restores defaults', () => {
    useAppStore.setState({ filters: { hiddenStateTypes: [], hiddenLabelIds: ['l1'], priorities: [1] } })
    useAppStore.getState().clearFilters()
    const { filters } = useAppStore.getState()
    expect(filters.hiddenStateTypes).toEqual(['completed', 'canceled'])
    expect(filters.hiddenLabelIds).toEqual([])
    expect(filters.priorities).toEqual([])
  })
})

// ── getFilteredIssues ─────────────────────────────────────────────────────────

describe('getFilteredIssues', () => {
  it('hides issues whose state type is in hiddenStateTypes', () => {
    useAppStore.setState({
      issues: [mockIssue('1', [], 'started'), mockIssue('2', [], 'completed')],
      filters: { hiddenStateTypes: ['completed'], hiddenLabelIds: [], priorities: [] },
    })
    const results = useAppStore.getState().getFilteredIssues()
    expect(results.map((i) => i.id)).toEqual(['1'])
  })

  it('hides issues where all labels are hidden', () => {
    useAppStore.setState({
      issues: [
        mockIssue('1', ['l1']),
        mockIssue('2', ['l2']),
        mockIssue('3', ['l1', 'l2']),
      ],
      filters: { hiddenStateTypes: [], hiddenLabelIds: ['l1'], priorities: [] },
    })
    const results = useAppStore.getState().getFilteredIssues()
    // Issue 1: only l1 (hidden) → filtered
    // Issue 2: only l2 (visible) → shown
    // Issue 3: l1 hidden + l2 visible → shown (not ALL labels hidden)
    expect(results.map((i) => i.id)).toEqual(['2', '3'])
  })

  it('always shows unlabeled issues even when label filter is active', () => {
    useAppStore.setState({
      issues: [mockIssue('1', []), mockIssue('2', ['l1'])],
      filters: { hiddenStateTypes: [], hiddenLabelIds: ['l1'], priorities: [] },
    })
    const results = useAppStore.getState().getFilteredIssues()
    // Issue 1: no labels → not filtered by label rule
    // Issue 2: only l1 (hidden) → filtered
    expect(results.map((i) => i.id)).toEqual(['1'])
  })

  it('skips the label filter entirely when hiddenLabelIds is empty', () => {
    useAppStore.setState({
      issues: [mockIssue('1', ['l1']), mockIssue('2', [])],
      filters: { hiddenStateTypes: [], hiddenLabelIds: [], priorities: [] },
    })
    expect(useAppStore.getState().getFilteredIssues()).toHaveLength(2)
  })

  it('filters by priority when priorities array is non-empty', () => {
    useAppStore.setState({
      issues: [mockIssue('1', [], 'started', 1), mockIssue('2', [], 'started', 2), mockIssue('3', [], 'started', 3)],
      filters: { hiddenStateTypes: [], hiddenLabelIds: [], priorities: [1, 3] },
    })
    const results = useAppStore.getState().getFilteredIssues()
    expect(results.map((i) => i.id)).toEqual(['1', '3'])
  })

  it('shows all issues when no filters active', () => {
    useAppStore.setState({
      issues: [mockIssue('1'), mockIssue('2')],
      filters: { hiddenStateTypes: [], hiddenLabelIds: [], priorities: [] },
    })
    expect(useAppStore.getState().getFilteredIssues()).toHaveLength(2)
  })
})

// ── getIssuesForLabel ─────────────────────────────────────────────────────────

describe('getIssuesForLabel', () => {
  beforeEach(() => {
    useAppStore.setState({
      issues: [
        mockIssue('1', []),          // unlabeled
        mockIssue('2', ['l1']),      // only l1
        mockIssue('3', ['l1', 'l2']), // l1 and l2
        mockIssue('4', ['l2']),      // only l2
      ],
      filters: { hiddenStateTypes: [], hiddenLabelIds: [], priorities: [] },
    })
  })

  it('returns unlabeled issues for null', () => {
    const results = useAppStore.getState().getIssuesForLabel(null)
    expect(results.map((i) => i.id)).toEqual(['1'])
  })

  it('returns issues that include the given label', () => {
    const results = useAppStore.getState().getIssuesForLabel('l1')
    expect(results.map((i) => i.id)).toContain('2')
    expect(results.map((i) => i.id)).toContain('3')
    expect(results.map((i) => i.id)).not.toContain('4')
  })

  it('multi-label issues appear in each bucket', () => {
    const inL1 = useAppStore.getState().getIssuesForLabel('l1')
    const inL2 = useAppStore.getState().getIssuesForLabel('l2')
    expect(inL1.map((i) => i.id)).toContain('3')
    expect(inL2.map((i) => i.id)).toContain('3')
  })

  it('respects active filters', () => {
    useAppStore.setState({ filters: { hiddenStateTypes: ['started'], hiddenLabelIds: [], priorities: [] } })
    // all mockIssue() use stateType 'started', so all are filtered out
    expect(useAppStore.getState().getIssuesForLabel(null)).toHaveLength(0)
    expect(useAppStore.getState().getIssuesForLabel('l1')).toHaveLength(0)
  })
})

// ── setLoading / bumpRefreshTime ──────────────────────────────────────────────

describe('setLoading', () => {
  it('sets isLoading to true', () => {
    useAppStore.getState().setLoading(true)
    expect(useAppStore.getState().isLoading).toBe(true)
  })

  it('sets isLoading to false', () => {
    useAppStore.setState({ isLoading: true })
    useAppStore.getState().setLoading(false)
    expect(useAppStore.getState().isLoading).toBe(false)
  })
})

describe('bumpRefreshTime', () => {
  it('updates lastRefreshTime to a recent timestamp', () => {
    const before = Date.now()
    useAppStore.getState().bumpRefreshTime()
    const after = useAppStore.getState().lastRefreshTime
    expect(after).toBeGreaterThanOrEqual(before)
    expect(after).toBeLessThanOrEqual(Date.now())
  })
})

// ── getAllStates ───────────────────────────────────────────────────────────────

describe('getAllStates', () => {
  it('returns unique states across all issues', () => {
    useAppStore.setState({
      issues: [
        mockIssue('1', [], 'started'),
        mockIssue('2', [], 'started'),   // same state type — deduped by state id
        mockIssue('3', [], 'unstarted'),
      ],
    })
    const states = useAppStore.getState().getAllStates()
    expect(states).toHaveLength(2)
    expect(states.map((s) => s.type)).toContain('started')
    expect(states.map((s) => s.type)).toContain('unstarted')
  })

  it('returns empty array when there are no issues', () => {
    expect(useAppStore.getState().getAllStates()).toEqual([])
  })

  it('skips issues with null state', () => {
    const issueNoState = { ...mockIssue('1'), state: null }
    useAppStore.setState({ issues: [issueNoState] })
    expect(useAppStore.getState().getAllStates()).toEqual([])
  })
})
