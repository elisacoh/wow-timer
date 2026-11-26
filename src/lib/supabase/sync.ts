import { applyCanonicalSessions, flushQueue, type SupabaseRpcClient, type SyncStatus } from '../idb/queue'
import { isRpcSessionRow, mapSessionFromRow } from './mappers'
import type { Session } from '../session/types'

export type { SyncStatus } from '../idb/queue'
export { mapSessionFromRow } from './mappers'

export function syncStatusFromSessions(sessions: Session[]): SyncStatus {
  if (sessions.some((s) => s.needsReview)) return 'needs_review'
  return 'synced'
}

export async function reconcileSessions(
  client: SupabaseRpcClient,
  since?: string | null,
): Promise<Session[]> {
  const args: Record<string, unknown> = {}
  if (since) args.p_since = since

  const { data, error } = await client.rpc('reconcile_sessions', args)
  if (error) throw new Error(error.message)

  const rows = Array.isArray(data) ? data : []
  const sessions = rows.filter(isRpcSessionRow).map(mapSessionFromRow)
  await applyCanonicalSessions(sessions)
  return sessions
}

export async function syncPendingMutations(client: SupabaseRpcClient) {
  return flushQueue(client)
}