import { describe, expect, it } from 'vitest'
import { resolveSyncStatus } from './useSyncStatus'

describe('resolveSyncStatus', () => {
  it('does not trust meta-only synced when queue has pending mutations', () => {
    expect(
      resolveSyncStatus({
        online: true,
        pendingCount: 2,
        storedStatus: 'synced',
        hasNeedsReviewSessions: false,
      }),
    ).toBe('syncing')
  })

  it('prioritizes needs_review', () => {
    expect(
      resolveSyncStatus({
        online: true,
        pendingCount: 0,
        storedStatus: 'synced',
        hasNeedsReviewSessions: true,
      }),
    ).toBe('needs_review')
  })
})