import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import {
  REALTIME_STALE_MS,
  computeViewerStale,
  mergeRealtimeRecord,
  resetSessionsRealtimeForTests,
  watchSessionsRealtime,
} from './realtime'

describe('computeViewerStale', () => {
  const now = 1_000_000

  it('is false when not assuming running', () => {
    expect(
      computeViewerStale(
        { channelState: 'disconnected', disconnectedAt: now - REALTIME_STALE_MS },
        false,
        now,
      ),
    ).toBe(false)
  })

  it('is false when channel is connected', () => {
    expect(
      computeViewerStale({ channelState: 'connected', disconnectedAt: null }, true, now),
    ).toBe(false)
  })

  it('is true after stale threshold while disconnected', () => {
    expect(
      computeViewerStale(
        { channelState: 'disconnected', disconnectedAt: now - REALTIME_STALE_MS },
        true,
        now,
      ),
    ).toBe(true)
  })
})

describe('mergeRealtimeRecord', () => {
  it('returns null for invalid payloads', async () => {
    await expect(mergeRealtimeRecord({})).resolves.toBeNull()
  })
})

describe('watchSessionsRealtime', () => {
  beforeEach(() => {
    resetSessionsRealtimeForTests()
  })

  it('no-ops when Supabase is not configured', () => {
    const onUpdated = vi.fn()
    const cleanup = watchSessionsRealtime('owner-1', onUpdated, {
      isConfigured: () => false,
    })
    cleanup()
    expect(onUpdated).not.toHaveBeenCalled()
  })

  it('subscribes, reconciles on launch, and merges postgres events', async () => {
    const onUpdated = vi.fn()
    const runSync = vi.fn().mockResolvedValue(undefined)
    const mergeRecord = vi.fn().mockResolvedValue({ id: 's1' })
    const attachLifecycle = vi.fn(() => () => {})

    let subscribeCb: ((status: string) => void) | undefined
    let postgresCb:
      | ((payload: { eventType: string; new: unknown; old: unknown }) => void)
      | undefined

    const channel: RealtimeChannel = {
      on: vi.fn((_event, _filter, cb) => {
        postgresCb = cb as typeof postgresCb
        return channel
      }),
      subscribe: vi.fn((cb) => {
        subscribeCb = cb as typeof subscribeCb
        return channel
      }),
    } as unknown as RealtimeChannel

    const client = {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(),
    } as unknown as SupabaseClient

    const cleanup = watchSessionsRealtime('owner-1', onUpdated, {
      isConfigured: () => true,
      getClient: () => client,
      getSyncClient: () => ({ rpc: vi.fn() }),
      runSync,
      mergeRecord,
      attachLifecycle,
    })

    expect(runSync).toHaveBeenCalledWith({
      ownerId: 'owner-1',
      rpcClient: expect.anything(),
    })
    expect(attachLifecycle).toHaveBeenCalled()

    subscribeCb?.('SUBSCRIBED')
    postgresCb?.({
      eventType: 'UPDATE',
      new: {
        id: 's1',
        user_id: 'owner-1',
        started_at: '2026-01-01T00:00:00.000Z',
        ended_at: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        deleted_at: null,
        version: 1,
        needs_review: false,
      },
      old: {},
    })

    await vi.waitFor(() => expect(mergeRecord).toHaveBeenCalled())
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())

    cleanup()
    expect(client.removeChannel).toHaveBeenCalledWith(channel)
  })
})