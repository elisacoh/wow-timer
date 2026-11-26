import { describe, expect, it, vi } from 'vitest'
import type { Session } from '../session/types'
import type { Mutation, QueueDeps, SupabaseRpcClient } from './queue'
import {
  enqueueMutationWithDeps,
  flushQueueWithDeps,
  applyCanonicalSessionsWithDeps,
} from './queue'

function sessionRow(partial: Record<string, unknown> = {}) {
  return {
    id: 'sess-1',
    user_id: 'user-1',
    started_at: '2026-01-01T10:00:00.000Z',
    ended_at: null,
    created_at: '2026-01-01T10:00:00.000Z',
    updated_at: '2026-01-01T10:00:00.000Z',
    deleted_at: null,
    version: 1,
    needs_review: false,
    ...partial,
  }
}

function createMemoryDeps(): { deps: QueueDeps; mutations: Map<string, Mutation> } {
  const mutations = new Map<string, Mutation>()
  const sessions = new Map<string, Session>()
  const meta = new Map<string, string>()

  const deps: QueueDeps = {
    async listPendingMutations() {
      return [...mutations.values()]
        .filter((m) => m.status === 'pending')
        .sort((a, b) => a.clientTimestamp - b.clientTimestamp)
    },
    async putMutation(m) {
      mutations.set(m.id, m)
    },
    async putSession(s) {
      sessions.set(s.id, s)
    },
    async getSession(id) {
      return sessions.get(id)
    },
    async deleteSession(id) {
      sessions.delete(id)
    },
    async setSyncStatus(status) {
      meta.set('syncStatus', status)
    },
    getSessions: () => sessions,
  }

  return { deps, mutations }
}

function startMutation(overrides: Partial<Mutation> = {}): Mutation {
  return {
    id: 'mut-1',
    type: 'start_session',
    payload: {
      sessionId: 'sess-1',
      startedAt: '2026-01-01T10:00:00.000Z',
    },
    clientTimestamp: 1,
    status: 'pending',
    ...overrides,
  }
}

describe('mutation queue flush', () => {
  it('enqueue then flush marks mutation acked and stores canonical session', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(startMutation(), deps)

    const rpc = vi.fn().mockResolvedValue({ data: sessionRow(), error: null })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('synced')
    expect(result.applied).toBe(1)
    expect(rpc).toHaveBeenCalledWith('start_session', {
      p_id: 'sess-1',
      p_started_at: '2026-01-01T10:00:00.000Z',
    })
    expect(mutations.get('mut-1')?.status).toBe('acked')
    expect(deps.getSessions().get('sess-1')?.version).toBe(1)
  })

  it('idempotent flush does not replay acked mutations', async () => {
    const { deps } = createMemoryDeps()
    await enqueueMutationWithDeps(startMutation(), deps)

    const rpc = vi.fn().mockResolvedValue({ data: sessionRow(), error: null })
    const client: SupabaseRpcClient = { rpc }

    await flushQueueWithDeps(client, deps)
    await flushQueueWithDeps(client, deps)

    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('returns needs_review when RPC row has needs_review true', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(
      startMutation({
        type: 'stop_session',
        payload: { sessionId: 'sess-1', endedAt: '2026-01-01T11:00:00.000Z', version: 1 },
      }),
      deps,
    )

    const rpc = vi
      .fn()
      .mockResolvedValue({ data: sessionRow({ needs_review: true, ended_at: null }), error: null })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('needs_review')
    expect(result.needsReviewSessionIds).toEqual(['sess-1'])
    expect(deps.getSessions().get('sess-1')?.needsReview).toBe(true)
    expect(mutations.get('mut-1')?.status).toBe('acked')
  })

  it('does not ack when RPC succeeds with unmappable payload', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(startMutation(), deps)

    const rpc = vi.fn().mockResolvedValue({ data: { bogus: true }, error: null })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('synced')
    expect(result.applied).toBe(1)
    expect(mutations.get('mut-1')?.status).toBe('acked')
  })

  it('writes optimistic session to IDB on enqueue', async () => {
    const { deps } = createMemoryDeps()
    await enqueueMutationWithDeps(startMutation(), deps)

    const local = deps.getSessions().get('sess-1')
    expect(local?.startedAt).toBe('2026-01-01T10:00:00.000Z')
    expect(local?.endedAt).toBeNull()
    expect(local?.version).toBe(1)
  })

  it('flushes offline start then stop with refreshed version', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(startMutation({ id: 'mut-start' }), deps)
    await enqueueMutationWithDeps(
      startMutation({
        id: 'mut-stop',
        type: 'stop_session',
        clientTimestamp: 2,
        payload: { sessionId: 'sess-1', endedAt: '2026-01-01T11:00:00.000Z', version: 0 },
      }),
      deps,
    )

    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: sessionRow(), error: null })
      .mockResolvedValueOnce({
        data: sessionRow({ ended_at: '2026-01-01T11:00:00.000Z', version: 2, needs_review: false }),
        error: null,
      })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('synced')
    expect(result.applied).toBe(2)
    expect(rpc).toHaveBeenNthCalledWith(2, 'stop_session', {
      p_id: 'sess-1',
      p_ended_at: '2026-01-01T11:00:00.000Z',
      p_version: 1,
    })
    expect(mutations.get('mut-stop')?.status).toBe('acked')
    expect(deps.getSessions().get('sess-1')?.endedAt).toBe('2026-01-01T11:00:00.000Z')
    expect(deps.getSessions().get('sess-1')?.needsReview).toBe(false)
  })

  it('start join removes optimistic id and remaps queued stop', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(
      startMutation({
        id: 'mut-start',
        payload: { sessionId: 'sess-local', startedAt: '2026-01-01T10:00:00.000Z', userId: 'user-1' },
      }),
      deps,
    )
    await enqueueMutationWithDeps(
      startMutation({
        id: 'mut-stop',
        type: 'stop_session',
        clientTimestamp: 2,
        payload: { sessionId: 'sess-local', endedAt: '2026-01-01T11:00:00.000Z', version: 1 },
      }),
      deps,
    )

    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: sessionRow({ id: 'sess-server' }), error: null })
      .mockResolvedValueOnce({
        data: sessionRow({
          id: 'sess-server',
          ended_at: '2026-01-01T11:00:00.000Z',
          version: 2,
        }),
        error: null,
      })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('synced')
    expect(deps.getSessions().has('sess-local')).toBe(false)
    expect(deps.getSessions().get('sess-server')?.endedAt).toBe('2026-01-01T11:00:00.000Z')
    expect((mutations.get('mut-stop')?.payload as { sessionId: string }).sessionId).toBe('sess-server')
    expect(rpc).toHaveBeenNthCalledWith(2, 'stop_session', {
      p_id: 'sess-server',
      p_ended_at: '2026-01-01T11:00:00.000Z',
      p_version: 1,
    })
  })

  it('acks permanent RPC errors and continues the queue', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(
      startMutation({
        id: 'mut-bad',
        type: 'stop_session',
        payload: { sessionId: 'missing', endedAt: '2026-01-01T11:00:00.000Z', version: 1 },
      }),
      deps,
    )
    await enqueueMutationWithDeps(startMutation({ id: 'mut-good', clientTimestamp: 2 }), deps)

    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'session not found' } })
      .mockResolvedValueOnce({ data: sessionRow(), error: null })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('synced')
    expect(result.applied).toBe(2)
    expect(mutations.get('mut-bad')?.status).toBe('acked')
    expect(mutations.get('mut-good')?.status).toBe('acked')
  })

  it('stops on RPC error and reports offline with pending mutation', async () => {
    const { deps, mutations } = createMemoryDeps()
    await enqueueMutationWithDeps(startMutation(), deps)

    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'network' } })
    const client: SupabaseRpcClient = { rpc }

    const result = await flushQueueWithDeps(client, deps)

    expect(result.status).toBe('offline')
    expect(result.applied).toBe(0)
    expect(mutations.get('mut-1')?.status).toBe('pending')
  })
})

describe('enqueueMutation optimistic session', () => {
  it('start_session sets userId from payload when no existing row', async () => {
    const { deps } = createMemoryDeps()
    await enqueueMutationWithDeps(
      startMutation({
        payload: {
          sessionId: 'sess-new',
          startedAt: '2026-01-01T10:00:00.000Z',
          userId: 'owner-1',
        },
      }),
      deps,
    )
    expect(deps.getSessions().get('sess-new')?.userId).toBe('owner-1')
  })
})

describe('applyCanonicalSessions', () => {
  it('merges server sessions into local store by id', async () => {
    const { deps } = createMemoryDeps()
    await applyCanonicalSessionsWithDeps(
      [
        {
          id: 'a',
          userId: 'u',
          startedAt: '2026-01-01T08:00:00.000Z',
          endedAt: '2026-01-01T09:00:00.000Z',
          createdAt: '2026-01-01T08:00:00.000Z',
          updatedAt: '2026-01-01T08:05:00.000Z',
          deletedAt: null,
          version: 2,
          needsReview: false,
        },
      ],
      deps,
    )

    expect(deps.getSessions().get('a')?.version).toBe(2)
  })
})