import { renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  AuthProvider,
  bindPendingInvites,
  handleAuthenticatedSession,
  resolveRoleContext,
  roleModeForFocus,
  useAuth,
  type AuthUser,
} from './useAuth'

function mockClient(overrides: Partial<SupabaseClient> = {}): SupabaseClient {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      signInWithOtp: vi.fn().mockResolvedValue({ data: {}, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      then: undefined,
    }),
    ...overrides,
  } as unknown as SupabaseClient
}

function wrapper(client: SupabaseClient | null, configured = true) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(AuthProvider, {
      runtime: {
        getClient: () => client,
        isConfigured: () => configured,
      },
      children,
    })
  }
}

describe('bindPendingInvites', () => {
  it('calls bind_pending_invites RPC', async () => {
    const client = mockClient()
    await bindPendingInvites(client)
    expect(client.rpc).toHaveBeenCalledWith('bind_pending_invites')
  })

  it('returns error message when RPC fails', async () => {
    const client = mockClient({
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: 'rpc failed' } }),
    } as unknown as Partial<SupabaseClient>)
    await expect(bindPendingInvites(client)).resolves.toBe('rpc failed')
  })
})

describe('roleModeForFocus', () => {
  it('is viewer when focusing another owner tracker', () => {
    expect(roleModeForFocus('me', 'other')).toBe('viewer')
    expect(roleModeForFocus('me', 'me')).toBe('player')
  })
})

describe('resolveRoleContext', () => {
  it('defaults to player on own tracker', async () => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
    }
    chain.eq.mockImplementation(() => ({
      ...chain,
      then: (resolve: (v: unknown) => void) =>
        resolve({ data: [{ tracker_owner_id: 'other-owner' }], error: null }),
    }))
    const client = mockClient({
      from: vi.fn().mockReturnValue(chain),
    } as unknown as Partial<SupabaseClient>)

    const ctx = await resolveRoleContext(client, 'user-1')
    expect(ctx.userId).toBe('user-1')
    expect(ctx.mode).toBe('player')
    expect(ctx.focusedTrackerOwnerId).toBe('user-1')
    expect(ctx.viewerOwnerIds).toEqual(['other-owner'])
  })
})

describe('handleAuthenticatedSession', () => {
  it('binds invites then resolves role context', async () => {
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
    }
    chain.eq.mockImplementation(() => ({
      ...chain,
      then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
    }))
    const client = mockClient({
      from: vi.fn().mockReturnValue(chain),
    } as unknown as Partial<SupabaseClient>)
    const user: AuthUser = { id: 'user-abc', email: 'a@b.c' }

    const { roleContext: ctx, inviteBindWarning } = await handleAuthenticatedSession(client, user)
    expect(client.rpc).toHaveBeenCalledWith('bind_pending_invites')
    expect(inviteBindWarning).toBeNull()
    expect(ctx.mode).toBe('player')
    expect(ctx.focusedTrackerOwnerId).toBe('user-abc')
  })
})

describe('useAuth', () => {
  it('reports not configured without crashing', async () => {
    const { result } = renderHook(() => useAuth(), {
      wrapper: wrapper(null, false),
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.configured).toBe(false)
    expect(result.current.user).toBeNull()
  })

  it('surfaces inviteBindWarning when bind RPC fails on session', async () => {
    const user = { id: 'user-x', email: 'x@y.z', app_metadata: {}, user_metadata: {}, aud: 'x', created_at: '' }
    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
    }
    chain.eq.mockImplementation(() => ({
      ...chain,
      then: (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
    }))
    const client = mockClient({
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user } },
          error: null,
        }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithOtp: vi.fn(),
        signOut: vi.fn(),
      },
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: 'bind down' } }),
      from: vi.fn().mockReturnValue(chain),
    } as unknown as Partial<SupabaseClient>)

    const { result } = renderHook(() => useAuth(), { wrapper: wrapper(client) })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.inviteBindWarning).toBe('bind down')
    expect(result.current.roleContext?.mode).toBe('player')
  })

  it('signInWithMagicLink calls signInWithOtp', async () => {
    const client = mockClient()
    const { result } = renderHook(() => useAuth(), {
      wrapper: wrapper(client),
    })

    await waitFor(() => expect(result.current.loading).toBe(false))

    const out = await result.current.signInWithMagicLink('player@example.com')
    expect(out.error).toBeNull()
    expect(client.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'player@example.com',
      options: { emailRedirectTo: window.location.origin },
    })
  })
})