import { useCallback, useEffect, useState } from 'react'
import { getDb } from '../lib/idb/db'
import type { Session } from '../lib/session/types'

export async function loadSessionsForOwner(ownerId: string): Promise<Session[]> {
  const db = await getDb()
  const all = await db.getAll('sessions')
  return all.filter((s) => s.userId === ownerId)
}

export function useSessions(ownerId: string, refreshKey = 0) {
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    setLoading(true)
    const next = await loadSessionsForOwner(ownerId)
    setSessions(next)
    setLoading(false)
  }, [ownerId])

  useEffect(() => {
    void reload()
  }, [reload, refreshKey])

  return { sessions, loading, reload }
}