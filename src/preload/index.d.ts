
export interface IpcResponse<T> {
  data?: T
  error?: string
}

export interface LinearLabel {
  id: string
  name: string
  color: string
}

export interface LinearState {
  id: string
  name: string
  type: string
  color: string
}

export interface LinearProject {
  id: string
  name: string
  color: string | null
}

export interface LinearIssue {
  id: string
  identifier: string
  title: string
  description: string | null
  priority: number
  url: string
  teamId: string | null
  assigneeId: string | null
  stateId: string | null
  state: LinearState | null
  labelIds: string[]
  labels: LinearLabel[]
  project: LinearProject | null
}

export interface LinearTeam {
  id: string
  name: string
  key: string
}

export interface LinearUser {
  id: string
  name: string
  email: string
}

export interface BucketPosition {
  x: number
  y: number
  width?: number
  height?: number
}

declare global {
  interface Window {
    electron: { process: { platform: string } }
    linear: {
      setApiKey(key: string): Promise<void>
      clearApiKey(): Promise<void>
      restoreAuth(): Promise<boolean>
      validateKey(key: string): Promise<IpcResponse<LinearUser>>
      getTeams(): Promise<IpcResponse<LinearTeam[]>>
      getIssues(teamId: string, excludeStateTypes?: string[]): Promise<IpcResponse<{ issues: LinearIssue[]; labels: LinearLabel[] }>>
      updateIssueLabels(
        issueId: string,
        addLabelIds: string[],
        removeLabelIds: string[]
      ): Promise<IpcResponse<{ success: boolean; labelIds: string[] }>>
      createIssue(input: {
        teamId: string
        title: string
        description?: string
        labelIds?: string[]
        stateId?: string
        priority?: number
      }): Promise<IpcResponse<{ id: string; identifier: string; url: string }>>
      createLabel(input: { teamId: string; name: string; color: string }): Promise<IpcResponse<LinearLabel>>
      getHiddenLabels(teamId: string): Promise<string[]>
      setHiddenLabels(teamId: string, labelIds: string[]): Promise<void>
      getBucketPositions(teamId: string): Promise<Record<string, BucketPosition>>
      setBucketPositions(teamId: string, positions: Record<string, BucketPosition>): Promise<void>
      getLastTeam(): Promise<string | null>
      setLastTeam(teamId: string): Promise<void>
      getIssueDescription(issueId: string): Promise<{ data?: { description: string | null }; error?: string }>
      openExternal(url: string): Promise<void>
    }
  }
}
