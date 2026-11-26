import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const realtimeUpdated = vi.hoisted(() => {
  let handler: (() => void) | null = null
  return {
    setHandler: (fn: () => void) => {
      handler = fn
    },
    fire: () => {
      handler?.()
    },
    reset: () => {
      handler = null
    },
  }
})

vi.mock('../lib/supabase/realtime', () => ({
  watchSessionsRealtime: (_ownerId: string, onUpdated: () => void) => {
    realtimeUpdated.setHandler(onUpdated)
    return () => realtimeUpdated.reset()
  },
}))
import type { Session } from '../lib/session/types'
import {
  computeElapsedMs,
  formatChrono,
  useTimer,
  type UseTimerDeps,
} from './useTimer'

describe('computeElapsedMs', () => {
  it('derives elapsed from startedAt wall clock, not accumulated ticks', () => {
    const started = '2026-01-01T10:00:00.000Z'
    const t0 = new Date(started).getTime()
    expect(computeElapsedMs(null, t0)).toBe(0)
    expect(computeElapsedMs(started, t0)).toBe(0)
    expect(computeElapsedMs(started, t0 + 5_000)).toBe(5_000)
    // Single jump — no per-second accumulation required
    expect(computeElapsedMs(started, t0 + 123_456)).toBe(123_456)
  })
})

describe('formatChrono', () => {
  it('formats HH:MM:SS', () => {
    expect(formatChrono(0)).toBe('00:00:00')
    expect(formatChrono(3_661_000)).toBe('01:01:01')
  })
})

function activeSession(startedAt: string): Session {
  return {
    id: 'sess-1',
    userId: 'user-1',
    startedAt,
    endedAt: null,
    createdAt: startedAt,
    updatedAt: startedAt,
    deletedAt: null,
    version: 0,
    needsReview: false,
  }
}

describe('useTimer elapsed tick', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    realtimeUpdated.reset()
  })

  it('updates elapsed when clock advances', async () => {
    const startedAt = '2026-01-01T10:00:00.000Z'
    const deps: UseTimerDeps = {
      findActiveSession: vi.fn().mockResolvedValue(activeSession(startedAt)),
      enqueueStart: vi.fn(),
      enqueueStop: vi.fn(),
    }

    const { result } = renderHook(() =>
      useTimer({ ownerId: 'user-1', canControl: true, deps }),
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.isRunning).toBe(true)
    expect(result.current.elapsedMs).toBe(0)

    await act(async () => {
      vi.advanceTimersByTime(9_000)
    })

    expect(result.current.elapsedMs).toBe(9_000)
    expect(result.current.startedAt).toBe(startedAt)
  })

  it('play/pause are no-ops when canControl is false', async () => {
    const deps: UseTimerDeps = {
      findActiveSession: vi.fn().mockResolvedValue(undefined),
      enqueueStart: vi.fn(),
      enqueueStop: vi.fn(),
    }

    const { result } = renderHook(() =>
      useTimer({ ownerId: 'user-1', canControl: false, deps }),
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.isRunning).toBe(false)

    await act(async () => {
      await result.current.play()
      await result.current.pause()
    })

    expect(deps.enqueueStart).not.toHaveBeenCalled()
    expect(deps.enqueueStop).not.toHaveBeenCalled()
  })
})

describe('useTimer play/pause mutations', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    realtimeUpdated.reset()
  })

  it('reloads active session when realtime notifies', async () => {
    const startedAt = '2026-01-01T11:00:00.000Z'
    let active: Session | undefined
    const deps: UseTimerDeps = {
      findActiveSession: vi.fn().mockImplementation(async () => active),
      enqueueStart: vi.fn(),
      enqueueStop: vi.fn(),
    }

    const { result } = renderHook(() =>
      useTimer({ ownerId: 'user-1', canControl: false, deps }),
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.isRunning).toBe(false)

    active = activeSession(startedAt)
    await act(async () => {
      realtimeUpdated.fire()
      await Promise.resolve()
    })

    expect(result.current.isRunning).toBe(true)
    expect(result.current.startedAt).toBe(startedAt)
  })

  it('play enqueues start, flushes, and calls onMutation', async () => {
    const flushAfterMutation = vi.fn().mockResolvedValue(undefined)
    const deps: UseTimerDeps = {
      findActiveSession: vi.fn().mockResolvedValue(undefined),
      enqueueStart: vi.fn().mockResolvedValue(undefined),
      enqueueStop: vi.fn(),
      flushAfterMutation,
    }
    const onMutation = vi.fn()

    const { result } = renderHook(() =>
      useTimer({ ownerId: 'user-1', canControl: true, deps, onMutation }),
    )

    await act(async () => {
      await result.current.play()
    })

    expect(deps.enqueueStart).toHaveBeenCalledOnce()
    expect(deps.enqueueStart).toHaveBeenCalledWith(
      expect.any(String),
      '2026-01-01T10:00:00.000Z',
      'user-1',
    )
    expect(flushAfterMutation).toHaveBeenCalled()
    expect(onMutation).toHaveBeenCalled()
  })

  it('play joining active session still flushes and calls onMutation', async () => {
    const startedAt = '2026-01-01T09:00:00.000Z'
    const flushAfterMutation = vi.fn().mockResolvedValue(undefined)
    const deps: UseTimerDeps = {
      findActiveSession: vi.fn().mockResolvedValue(activeSession(startedAt)),
      enqueueStart: vi.fn(),
      enqueueStop: vi.fn(),
      flushAfterMutation,
    }
    const onMutation = vi.fn()

    const { result } = renderHook(() =>
      useTimer({ ownerId: 'user-1', canControl: true, deps, onMutation }),
    )

    await act(async () => {
      await Promise.resolve()
    })
    vi.mocked(deps.findActiveSession).mockClear()

    await act(async () => {
      await result.current.play()
    })

    expect(deps.enqueueStart).not.toHaveBeenCalled()
    expect(flushAfterMutation).toHaveBeenCalled()
    expect(onMutation).toHaveBeenCalled()
  })

  it('pause enqueues stop, flushes, and calls onMutation', async () => {
    const startedAt = '2026-01-01T10:00:00.000Z'
    const flushAfterMutation = vi.fn().mockResolvedValue(undefined)
    const deps: UseTimerDeps = {
      findActiveSession: vi.fn().mockResolvedValue(activeSession(startedAt)),
      enqueueStart: vi.fn(),
      enqueueStop: vi.fn().mockResolvedValue(undefined),
      flushAfterMutation,
    }
    const onMutation = vi.fn()

    const { result } = renderHook(() =>
      useTimer({ ownerId: 'user-1', canControl: true, deps, onMutation }),
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      await result.current.pause()
    })

    expect(deps.enqueueStop).toHaveBeenCalledOnce()
    expect(deps.enqueueStop).toHaveBeenCalledWith('sess-1', '2026-01-01T10:00:00.000Z', 0)
    expect(flushAfterMutation).toHaveBeenCalled()
    expect(onMutation).toHaveBeenCalled()
  })
})