import { create } from 'zustand'
import type { LinearIssue, LinearLabel, LinearTeam, LinearState } from '../../../preload/index.d'

export interface DraftCard {
  id: string // local draft ID (e.g. "draft-<uuid>")
  sourceIssueId: string
  issue: LinearIssue
}

interface Filters {
  hiddenStateTypes: string[]  // state types excluded from view; default: ['completed', 'canceled']
  hiddenLabelIds: string[]    // label IDs excluded from view; default: []
  priorities: number[]
}

interface AppState {
  // Auth
  isAuthenticated: boolean
  setAuth: () => void
  clearAuth: () => void

  // Project
  selectedTeam: LinearTeam | null
  setSelectedTeam: (project: LinearTeam | null) => void

  // Issues + labels (loaded per project)
  issues: LinearIssue[]
  labels: LinearLabel[]
  isLoading: boolean
  loadError: string | null
  setIssuesData: (issues: LinearIssue[], labels: LinearLabel[]) => void
  setLoading: (loading: boolean) => void
  setLoadError: (error: string | null) => void
  addTeamLabel: (label: LinearLabel) => void

  // Optimistic label mutations
  addLabelToIssue: (issueId: string, label: LinearLabel) => void
  removeLabelFromIssue: (issueId: string, labelId: string) => void
  rollbackIssueLabelChange: (issueId: string, previousLabels: LinearLabel[]) => void

  // Draft cards (local only)
  draftCards: DraftCard[]
  addDraftCard: (draft: DraftCard) => void
  removeDraftCard: (draftId: string) => void

  // Auto-refresh timer coordination
  lastRefreshTime: number
  bumpRefreshTime: () => void

  // Filters
  filters: Filters
  setFilters: (filters: Partial<Filters>) => void
  clearFilters: () => void

  // Derived: issues grouped by label bucket
  getIssuesForLabel: (labelId: string | null) => LinearIssue[]
  getFilteredIssues: () => LinearIssue[]
  getAllStates: () => LinearState[]
}

const DEFAULT_FILTERS: Filters = { hiddenStateTypes: ['completed', 'canceled'], hiddenLabelIds: [], priorities: [] }

export const useAppStore = create<AppState>((set, get) => ({
  // Auth
  isAuthenticated: false,
  setAuth: () => set({ isAuthenticated: true }),
  clearAuth: () => set({ isAuthenticated: false }),

  // Project
  selectedTeam: null,
  setSelectedTeam: (project) =>
    set({ selectedTeam: project, issues: [], labels: [], loadError: null, filters: DEFAULT_FILTERS }),

  // Issues + labels
  issues: [],
  labels: [],
  isLoading: false,
  loadError: null,
  setIssuesData: (issues, labels) => set({ issues, labels, isLoading: false, loadError: null }),
  setLoading: (isLoading) => set({ isLoading }),
  setLoadError: (loadError) => set({ loadError, isLoading: false }),
  addTeamLabel: (label) => set((state) => ({ labels: [...state.labels, label] })),

  // Optimistic mutations
  addLabelToIssue: (issueId, label) =>
    set((state) => {
      const updatedIssue = state.issues.find((i) => i.id === issueId && !i.labelIds.includes(label.id))
      const newIssue = updatedIssue
        ? { ...updatedIssue, labelIds: [...updatedIssue.labelIds, label.id], labels: [...updatedIssue.labels, label] }
        : null
      return {
        issues: newIssue
          ? state.issues.map((i) => (i.id === issueId ? newIssue : i))
          : state.issues,
        draftCards: newIssue
          ? state.draftCards.map((d) => d.sourceIssueId === issueId ? { ...d, issue: newIssue } : d)
          : state.draftCards,
      }
    }),

  removeLabelFromIssue: (issueId, labelId) =>
    set((state) => {
      const existing = state.issues.find((i) => i.id === issueId)
      if (!existing) return {}
      const newIssue = {
        ...existing,
        labelIds: existing.labelIds.filter((id) => id !== labelId),
        labels: existing.labels.filter((l) => l.id !== labelId),
      }
      return {
        issues: state.issues.map((i) => (i.id === issueId ? newIssue : i)),
        draftCards: state.draftCards.map((d) => (d.sourceIssueId === issueId ? { ...d, issue: newIssue } : d)),
      }
    }),

  rollbackIssueLabelChange: (issueId, previousLabels) =>
    set((state) => {
      const existing = state.issues.find((i) => i.id === issueId)
      if (!existing) return {}
      const newIssue = { ...existing, labels: previousLabels, labelIds: previousLabels.map((l) => l.id) }
      return {
        issues: state.issues.map((i) => (i.id === issueId ? newIssue : i)),
        draftCards: state.draftCards.map((d) => (d.sourceIssueId === issueId ? { ...d, issue: newIssue } : d)),
      }
    }),

  // Draft cards
  draftCards: [],
  addDraftCard: (draft) => set((state) => ({ draftCards: [...state.draftCards, draft] })),
  removeDraftCard: (draftId) =>
    set((state) => ({ draftCards: state.draftCards.filter((d) => d.id !== draftId) })),

  // Auto-refresh timer coordination
  lastRefreshTime: 0,
  bumpRefreshTime: () => set({ lastRefreshTime: Date.now() }),

  // Filters
  filters: DEFAULT_FILTERS,
  setFilters: (partial) =>
    set((state) => ({ filters: { ...state.filters, ...partial } })),
  clearFilters: () => set({ filters: DEFAULT_FILTERS }),

  // Derived selectors
  getFilteredIssues: () => {
    const { issues, filters } = get()
    const hiddenTypes = new Set(filters.hiddenStateTypes)
    const hiddenLabels = new Set(filters.hiddenLabelIds)
    return issues.filter((issue) => {
      if (issue.state && hiddenTypes.has(issue.state.type)) return false
      if (hiddenLabels.size > 0 && issue.labelIds.length > 0 && issue.labelIds.every((id) => hiddenLabels.has(id))) return false
      if (filters.priorities.length > 0 && !filters.priorities.includes(issue.priority)) return false
      return true
    })
  },

  getIssuesForLabel: (labelId) => {
    const filtered = get().getFilteredIssues()
    if (labelId === null) return filtered.filter((i) => i.labelIds.length === 0)
    return filtered.filter((i) => i.labelIds.includes(labelId))
  },

  getAllStates: () => {
    const { issues } = get()
    const seen = new Map<string, LinearState>()
    for (const issue of issues) {
      if (issue.state && !seen.has(issue.state.id)) seen.set(issue.state.id, issue.state)
    }
    return [...seen.values()]
  },
}))
