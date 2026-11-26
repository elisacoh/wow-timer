import {
  enqueueMutation,
  flushQueue,
  type UpsertSessionPayload,
} from '../idb/queue'
import { createSyncClient } from '../supabase/client'
import type { Session } from './types'

export async function upsertSessionMutation(
  payload: UpsertSessionPayload,
): Promise<void> {
  await enqueueMutation({
    id: crypto.randomUUID(),
    type: 'upsert_session',
    payload,
    clientTimestamp: Date.now(),
    status: 'pending',
  })
  const client = createSyncClient()
  if (client) await flushQueue(client)
}

export async function softDeleteSessionMutation(session: Session): Promise<void> {
  await enqueueMutation({
    id: crypto.randomUUID(),
    type: 'soft_delete_session',
    payload: { sessionId: session.id, version: session.version },
    clientTimestamp: Date.now(),
    status: 'pending',
  })
  const client = createSyncClient()
  if (client) await flushQueue(client)
}