import type { Session } from '../session/types'

export type RpcSessionRow = {
  id: string
  user_id: string
  started_at: string
  ended_at: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
  version: number
  needs_review: boolean
}

export function mapSessionFromRow(row: RpcSessionRow): Session {
  return {
    id: row.id,
    userId: row.user_id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    version: row.version,
    needsReview: row.needs_review,
  }
}

export function isRpcSessionRow(value: unknown): value is RpcSessionRow {
  if (!value || typeof value !== 'object') return false
  const o = value as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.user_id === 'string' &&
    typeof o.started_at === 'string' &&
    typeof o.version === 'number' &&
    typeof o.needs_review === 'boolean'
  )
}