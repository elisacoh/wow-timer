import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getDb } from '../lib/idb/db'
import {
  enqueueMutation,
  flushQueue,
  type StartSessionPayload,
  type StopSessionPayload,
} from '../lib/idb/queue'
import { createSyncClient } from '../lib/supabase/client'
import { watchSessionsRealtime } from '../lib/supabase/realtime'
import type { Session } from '../lib/session/types'
import { formatChrono } from '../lib/format/duration'

export { formatChrono }

const LONG_SESSION_MS = 3 * 60 * 60 * 1000

export function computeElapsedMs(startedAt: string | null, nowMs: number): number {
  if (!startedAt) return 0
  return Math.max(0, nowMs - new Date(startedAt).getTime())
}

export type UseTimerDeps = {
  findActiveSession(ownerId: string): Promise<Session | undefined>
  enqueueStart(sessionId: string, startedAt: string, ownerId: string): Promise<void>
  enqueueStop(sessionId: string, endedAt: string, version: number): Promise<void>
  flushAfterMutation?(): Promise<void>
}

export async function findActiveSessionForOwner(ownerId: string): Promise<Session | undefined> {
  const db = await getDb()
  const all = await db.getAll('sessions')
  return all.find(
    (s) => s.userId === ownerId && s.endedAt === null && s.deletedAt === null,
  )
}

async function defaultEnqueueStart(
  sessionId: string,
  startedAt: string,
  ownerId: string,
): Promise<void> {
  const payload: StartSessionPayload = { sessionId, startedAt, userId: ownerId }
  await enqueueMutation({
    id: crypto.randomUUID(),
    type: 'start_session',
    payload,
    clientTimestamp: Date.now(),
    status: 'pending',
  })
}

async function defaultEnqueueStop(
  sessionId: string,
  endedAt: string,
  version: number,
): Promise<void> {
  const payload: StopSessionPayload = { sessionId, endedAt, version }
  await enqueueMutation({
    id: crypto.randomUUID(),
    type: 'stop_session',
    payload,
    clientTimestamp: Date.now(),
    status: 'pending',
  })
}

async function defaultFlush(): Promise<void> {
  const client = createSyncClient()
  if (!client) return
  await flushQueue(client)
}

export function createDefaultTimerDeps(): UseTimerDeps {
  return {
    findActiveSession: findActiveSessionForOwner,
    enqueueStart: defaultEnqueueStart,
    enqueueStop: defaultEnqueueStop,
    flushAfterMutation: defaultFlush,
  }
}

export type UseTimerOptions = {
  ownerId: string
  canControl: boolean
  deps?: UseTimerDeps
  onMutation?: () => void
}

export function useTimer({
  ownerId,
  canControl,
  deps: depsProp,
  onMutation,
}: UseTimerOptions) {
  const depsRef = useRef(depsProp ?? createDefaultTimerDeps())
  depsRef.current = depsProp ?? createDefaultTimerDeps()

  const [activeSession, setActiveSession] = useState<Session | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const longNotifiedRef = useRef(false)

  const reload = useCallback(async () => {
    const active = await depsRef.current.findActiveSession(ownerId)
    setActiveSession(active ?? null)
    if (!active) {
      longNotifiedRef.current = false
    }
  }, [ownerId])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!ownerId) return
    return watchSessionsRealtime(ownerId, () => {
      void reload()
    })
  }, [ownerId, reload])

  const isRunning = activeSession !== null
  const startedAt = activeSession?.startedAt ?? null

  useEffect(() => {
    if (!isRunning) return
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [isRunning])

  useEffect(() => {
    setNowMs(Date.now())
  }, [startedAt])

  const elapsedMs = useMemo(
    () => computeElapsedMs(startedAt, nowMs),
    [startedAt, nowMs],
  )

  useEffect(() => {
    if (!isRunning || elapsedMs < LONG_SESSION_MS || longNotifiedRef.current) return
    longNotifiedRef.current = true
    if (typeof Notification === 'undefined') return
    void (async () => {
      try {
        if (Notification.permission === 'default') {
          await Notification.requestPermission()
        }
        if (Notification.permission === 'granted') {
          new Notification('WoW Timer', {
            body: '3 heures de jeu — pense à faire une pause !',
            tag: 'wow-timer-long-session',
          })
        }
      } catch {
        /* best-effort */
      }
    })()
  }, [isRunning, elapsedMs])

  const play = useCallback(async () => {
    if (!canControl) return
    const existing = await depsRef.current.findActiveSession(ownerId)
    if (existing) {
      setActiveSession(existing)
      await depsRef.current.flushAfterMutation?.()
      onMutation?.()
      return
    }
    const sessionId = crypto.randomUUID()
    const started = new Date().toISOString()
    await depsRef.current.enqueueStart(sessionId, started, ownerId)
    await depsRef.current.flushAfterMutation?.()
    await reload()
    onMutation?.()
  }, [canControl, ownerId, reload, onMutation])

  const pause = useCallback(async () => {
    if (!canControl) return
    const active = await depsRef.current.findActiveSession(ownerId)
    if (!active) return
    const endedAt = new Date().toISOString()
    await depsRef.current.enqueueStop(active.id, endedAt, active.version)
    await depsRef.current.flushAfterMutation?.()
    setActiveSession(null)
    longNotifiedRef.current = false
    onMutation?.()
    await reload()
  }, [canControl, ownerId, reload, onMutation])

  return {
    isRunning,
    startedAt,
    elapsedMs,
    chrono: formatChrono(elapsedMs),
    play,
    pause,
  }
}