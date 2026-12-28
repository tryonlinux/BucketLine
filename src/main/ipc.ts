import { ipcMain, shell, safeStorage } from 'electron'
import { LinearClient } from '@linear/sdk'
import Store from 'electron-store'

const store = new Store()

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function isValidId(id: string): boolean {
  return UUID_RE.test(id)
}

function storeApiKey(key: string): void {
  if (safeStorage.isEncryptionAvailable()) {
    store.set('apiKey', safeStorage.encryptString(key).toString('base64'))
    store.set('apiKeyEncrypted', true)
  } else {
    store.set('apiKey', key)
    store.set('apiKeyEncrypted', false)
  }
}

function loadApiKey(): string | null {
  const raw = store.get('apiKey', null) as string | null
  if (!raw) return null
  const encrypted = store.get('apiKeyEncrypted', false) as boolean
  if (encrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(raw, 'base64'))
    } catch {
      // Decryption failed — app identity changed (e.g. Electron update, or dev vs
      // production mismatch). Clear the stale entry so the user is prompted to
      // re-enter rather than silently failing on every launch.
      store.delete('apiKey')
      store.delete('apiKeyEncrypted')
      return null
    }
  }
  // Plaintext (either encryption unavailable, or legacy unencrypted key) — migrate on next save
  return raw
}

function getClient(): LinearClient {
  const apiKey = loadApiKey()
  if (!apiKey) throw new Error('No API key configured')
  return new LinearClient({ apiKey })
}

export function registerIpcHandlers(): void {
  // ── API Key storage ──────────────────────────────────────────────────────────
  ipcMain.handle('linear:setApiKey', (_e, key: string) => storeApiKey(key))
  ipcMain.handle('linear:clearApiKey', () => { store.delete('apiKey'); store.delete('apiKeyEncrypted') })

  // ── Restore auth on launch — validates stored key, returns boolean ──────────
  ipcMain.handle('linear:restoreAuth', async () => {
    const key = loadApiKey()
    if (!key) return false
    try {
      const client = new LinearClient({ apiKey: key })
      await client.viewer
      return true
    } catch {
      return false
    }
  })

  // ── Validate key ─────────────────────────────────────────────────────────────
  ipcMain.handle('linear:validateKey', async (_e, key: string) => {
    try {
      const client = new LinearClient({ apiKey: key })
      const viewer = await client.viewer
      return { data: { id: viewer.id, name: viewer.name, email: viewer.email } }
    } catch {
      return { error: 'Invalid API key' }
    }
  })

  // ── Teams ─────────────────────────────────────────────────────────────────────
  ipcMain.handle('linear:getTeams', async () => {
    try {
      const client = getClient()
      const result = await client.teams()
      const data = result.nodes.map((t) => ({
        id: t.id,
        name: t.name,
        key: t.key,
      }))
      return { data }
    } catch (e: unknown) {
      return { error: (e as Error).message }
    }
  })

  // ── Issues + labels + states for a team ──────────────────────────────────────
  // Fetches directly from the team — labelIds/stateId/teamId are direct fields
  // on Issue so we avoid N+1 by doing one labels + one states fetch per team.
  ipcMain.handle('linear:getIssues', async (_e, teamId: string, excludeStateTypes: string[] = ['completed', 'canceled']) => {
    try {
      const client = getClient()
      const team = await client.team(teamId)

      const stateFilter = excludeStateTypes.length > 0
        ? { state: { type: { nin: excludeStateTypes } } }
        : undefined

      const [issuesResult, labelsResult, statesResult] = await Promise.all([
        team.issues({ first: 250, filter: stateFilter }),
        team.labels({ first: 250 }),
        team.states({ first: 100 }),
      ])

      const labelMap = new Map(
        labelsResult.nodes.map((l) => [l.id, { id: l.id, name: l.name, color: l.color }])
      )
      const stateMap = new Map(
        statesResult.nodes.map((s) => [s.id, { id: s.id, name: s.name, type: s.type, color: s.color }])
      )

      // Fetch each unique project ID once
      const uniqueProjectIds = [...new Set(
        issuesResult.nodes.map((i) => i.projectId).filter((id): id is string => !!id)
      )]
      const projectMap = new Map<string, { id: string; name: string; color: string | null }>()
      if (uniqueProjectIds.length > 0) {
        const fetched = await Promise.allSettled(uniqueProjectIds.map((id) => client.project(id)))
        fetched.forEach((result, i) => {
          if (result.status === 'fulfilled') {
            const p = result.value
            projectMap.set(uniqueProjectIds[i], { id: p.id, name: p.name, color: p.color ?? null })
          }
        })
      }

      const issues = issuesResult.nodes.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        description: issue.description ?? null,
        priority: issue.priority,
        url: issue.url,
        teamId: issue.teamId ?? null,
        assigneeId: issue.assigneeId ?? null,
        stateId: issue.stateId ?? null,
        state: issue.stateId ? (stateMap.get(issue.stateId) ?? null) : null,
        labelIds: issue.labelIds,
        labels: issue.labelIds
          .map((id) => labelMap.get(id))
          .filter((l): l is NonNullable<typeof l> => l !== undefined),
        project: issue.projectId ? (projectMap.get(issue.projectId) ?? null) : null,
      }))

      const labels = [...labelMap.values()]

      return { data: { issues, labels } }
    } catch (e: unknown) {
      return { error: (e as Error).message }
    }
  })

  // ── Fetch single issue description ───────────────────────────────────────────
  ipcMain.handle('linear:getIssueDescription', async (_e, issueId: string) => {
    try {
      const client = getClient()
      const issue = await client.issue(issueId)
      return { data: { description: issue.description ?? null } }
    } catch (e: unknown) {
      return { error: (e as Error).message }
    }
  })

  // ── Update issue labels ───────────────────────────────────────────────────────
  // Fetches the live labelIds from Linear before applying add/remove so concurrent
  // edits by other users don't get silently clobbered.
  ipcMain.handle(
    'linear:updateIssueLabels',
    async (_e, issueId: string, addLabelIds: string[], removeLabelIds: string[]) => {
      try {
        const client = getClient()
        const issue = await client.issue(issueId)
        const liveLabelIds = issue.labelIds
        const newIds = [
          ...liveLabelIds.filter((id) => !removeLabelIds.includes(id)),
          ...addLabelIds.filter((id) => !liveLabelIds.includes(id)),
        ]
        await client.updateIssue(issueId, { labelIds: newIds })
        return { data: { success: true, labelIds: newIds } }
      } catch (e: unknown) {
        return { error: (e as Error).message }
      }
    }
  )

  // ── Create issue (duplicate workflow) ────────────────────────────────────────
  ipcMain.handle(
    'linear:createIssue',
    async (_e, input: { teamId: string; title: string; description?: string; labelIds?: string[]; stateId?: string; priority?: number }) => {
      try {
        const client = getClient()
        const payload = await client.createIssue(input)
        const issue = await payload.issue
        if (!issue) return { error: 'Issue creation returned no issue' }
        return { data: { id: issue.id, identifier: issue.identifier, url: issue.url } }
      } catch (e: unknown) {
        return { error: (e as Error).message }
      }
    }
  )

  // ── Create label (new bucket) ────────────────────────────────────────────────
  ipcMain.handle(
    'linear:createLabel',
    async (_e, input: { teamId: string; name: string; color: string }) => {
      // Forward only these fields: a missing teamId would create a workspace-wide
      // label, and other IssueLabelCreateInput fields (isGroup, parentId…) aren't used.
      if (!input || !isValidId(input.teamId) || typeof input.name !== 'string' || !input.name.trim() || typeof input.color !== 'string') {
        return { error: 'Invalid label input' }
      }
      try {
        const client = getClient()
        const payload = await client.createIssueLabel({ teamId: input.teamId, name: input.name, color: input.color })
        const label = await payload.issueLabel
        if (!label) return { error: 'Label creation returned no label' }
        return { data: { id: label.id, name: label.name, color: label.color } }
      } catch (e: unknown) {
        return { error: (e as Error).message }
      }
    }
  )

  // ── Bucket layout persistence ─────────────────────────────────────────────────
  ipcMain.handle('linear:getBucketPositions', (_e, teamId: string) => {
    if (!isValidId(teamId)) return {}
    return store.get(`bucketPositions.${teamId}`, {})
  })
  ipcMain.handle(
    'linear:setBucketPositions',
    (_e, teamId: string, positions: Record<string, { x: number; y: number }>) => {
      if (!isValidId(teamId)) return
      store.set(`bucketPositions.${teamId}`, positions)
    }
  )

  // ── Hidden label filter persistence ──────────────────────────────────────────
  ipcMain.handle('linear:getHiddenLabels', (_e, teamId: string) => {
    if (!isValidId(teamId)) return []
    return store.get(`hiddenLabels.${teamId}`, [])
  })
  ipcMain.handle('linear:setHiddenLabels', (_e, teamId: string, labelIds: string[]) => {
    if (!isValidId(teamId) || !Array.isArray(labelIds) || !labelIds.every(isValidId)) return
    store.set(`hiddenLabels.${teamId}`, labelIds)
  })

  // ── Last selected team ────────────────────────────────────────────────────────
  ipcMain.handle('linear:getLastTeam', () => store.get('lastTeam', null))
  ipcMain.handle('linear:setLastTeam', (_e, teamId: string) => {
    if (!isValidId(teamId)) return
    store.set('lastTeam', teamId)
  })

  // ── Open URL in system browser ────────────────────────────────────────────────
  ipcMain.handle('linear:openExternal', async (_e, url: string) => {
    try {
      const { protocol } = new URL(url)
      if (protocol === 'https:' || protocol === 'http:') {
        return await shell.openExternal(url)
      }
    } catch { /* invalid URL — ignore */ }
  })
}
