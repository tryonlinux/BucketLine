import { useCallback, useRef } from 'react'
import { useAppStore } from '../store/appStore'
import { toast } from '../components/Toast'
import type { LinearLabel, LinearIssue } from '../../../preload/index.d'

export function useLinear() {
  const { selectedTeam, setIssuesData, setLoading, setLoadError, addLabelToIssue, removeLabelFromIssue, rollbackIssueLabelChange, bumpRefreshTime } = useAppStore()
  const isDraggingRef = useRef(false)
  const pendingRefreshRef = useRef(false)

  const loadIssues = useCallback(async (projectId: string, excludeStateTypes: string[] = ['completed', 'canceled']) => {
    setLoading(true)
    const result = await window.linear.getIssues(projectId, excludeStateTypes)
    if (result.error || !result.data) {
      setLoadError(result.error ?? 'Failed to load issues')
      return
    }
    setIssuesData(result.data.issues, result.data.labels)
  }, [setIssuesData, setLoading, setLoadError])

  const refresh = useCallback(async () => {
    if (!selectedTeam) return
    if (isDraggingRef.current) {
      pendingRefreshRef.current = true
      return
    }
    // Mirror the active filter: don't fetch state types the user has hidden
    const { filters } = useAppStore.getState()
    const excludeStateTypes = ['completed', 'canceled'].filter((t) => filters.hiddenStateTypes.includes(t))
    const result = await window.linear.getIssues(selectedTeam.id, excludeStateTypes)
    if (result.error || !result.data) return

    // Merge silently — don't trigger loading state
    const store = useAppStore.getState()
    const { issues: newIssues, labels: newLabels } = result.data
    const existingDraftSourceIds = new Set(store.draftCards.map(d => d.sourceIssueId))

    // Keep draft-referenced issues in the store even if they'd be removed
    const merged = newIssues.map(newIssue => {
      const existing = store.issues.find(i => i.id === newIssue.id)
      return existing ? { ...existing, ...newIssue } : newIssue
    })

    // Add back any issues only referenced by drafts that didn't come back
    const incomingIds = new Set(newIssues.map(i => i.id))
    for (const existing of store.issues) {
      if (!incomingIds.has(existing.id) && existingDraftSourceIds.has(existing.id)) {
        merged.push(existing)
      }
    }

    setIssuesData(merged, newLabels)
    bumpRefreshTime()
  }, [selectedTeam, setIssuesData, bumpRefreshTime])

  const addLabel = useCallback(async (issue: LinearIssue, label: LinearLabel) => {
    // Optimistic update
    addLabelToIssue(issue.id, label)
    const result = await window.linear.updateIssueLabels(
      issue.id,
      issue.labelIds,
      [label.id],
      []
    )
    if (result.error) {
      rollbackIssueLabelChange(issue.id, issue.labels)
      toast(`Failed to add label: ${result.error}`)
      return { error: result.error }
    }
    return { data: result.data }
  }, [addLabelToIssue, rollbackIssueLabelChange])

  const removeLabel = useCallback(async (issue: LinearIssue, labelId: string) => {
    const previousLabels = issue.labels
    removeLabelFromIssue(issue.id, labelId)
    const result = await window.linear.updateIssueLabels(
      issue.id,
      issue.labelIds,
      [],
      [labelId]
    )
    if (result.error) {
      rollbackIssueLabelChange(issue.id, previousLabels)
      toast(`Failed to remove label: ${result.error}`)
      return { error: result.error }
    }
    return { data: result.data }
  }, [removeLabelFromIssue, rollbackIssueLabelChange])

  const moveToLabel = useCallback(async (issue: LinearIssue, targetLabel: LinearLabel, sourceLabelId: string | null) => {
    addLabelToIssue(issue.id, targetLabel)
    if (sourceLabelId) removeLabelFromIssue(issue.id, sourceLabelId)
    const result = await window.linear.updateIssueLabels(
      issue.id,
      issue.labelIds,
      [targetLabel.id],
      sourceLabelId ? [sourceLabelId] : []
    )
    if (result.error) {
      rollbackIssueLabelChange(issue.id, issue.labels)
      toast(`Failed to move issue: ${result.error}`)
      return { error: result.error }
    }
    return { data: result.data }
  }, [addLabelToIssue, removeLabelFromIssue, rollbackIssueLabelChange])

  const setDragging = useCallback((dragging: boolean) => {
    isDraggingRef.current = dragging
    if (!dragging && pendingRefreshRef.current) {
      pendingRefreshRef.current = false
      refresh()
    }
  }, [refresh])

  return { loadIssues, refresh, addLabel, removeLabel, moveToLabel, setDragging }
}
