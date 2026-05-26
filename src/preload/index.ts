import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const linear = {
  // Key storage
  getApiKey: (): Promise<string | null> => ipcRenderer.invoke('linear:getApiKey'),
  setApiKey: (key: string): Promise<void> => ipcRenderer.invoke('linear:setApiKey', key),
  clearApiKey: (): Promise<void> => ipcRenderer.invoke('linear:clearApiKey'),

  // Auth
  validateKey: (key: string) => ipcRenderer.invoke('linear:validateKey', key),

  // Teams
  getTeams: () => ipcRenderer.invoke('linear:getTeams'),

  // Issues + labels for a team
  getIssues: (teamId: string, excludeStateTypes?: string[]) => ipcRenderer.invoke('linear:getIssues', teamId, excludeStateTypes),

  // Mutations
  updateIssueLabels: (issueId: string, currentLabelIds: string[], addLabelIds: string[], removeLabelIds: string[]) =>
    ipcRenderer.invoke('linear:updateIssueLabels', issueId, currentLabelIds, addLabelIds, removeLabelIds),
  createIssue: (input: { teamId: string; title: string; description?: string; labelIds?: string[]; stateId?: string; priority?: number }) =>
    ipcRenderer.invoke('linear:createIssue', input),

  // Layout persistence
  getBucketPositions: (teamId: string) => ipcRenderer.invoke('linear:getBucketPositions', teamId),
  setBucketPositions: (teamId: string, positions: Record<string, { x: number; y: number }>) =>
    ipcRenderer.invoke('linear:setBucketPositions', teamId, positions),

  // Last team memory
  getLastTeam: (): Promise<string | null> => ipcRenderer.invoke('linear:getLastTeam'),
  setLastTeam: (teamId: string): Promise<void> => ipcRenderer.invoke('linear:setLastTeam', teamId),

  // Fetch single issue description (on demand)
  getIssueDescription: (issueId: string): Promise<{ data?: { description: string | null }; error?: string }> =>
    ipcRenderer.invoke('linear:getIssueDescription', issueId),

  // Open URL in system browser
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('linear:openExternal', url),
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('linear', linear)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.linear = linear
}
