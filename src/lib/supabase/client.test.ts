import { beforeEach, describe, expect, it, vi } from 'vitest'

const createClientMock = vi.fn((url: string, key: string) => ({ url, key, kind: 'supabase' }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...(args as [string, string])),
}))

import { createBrowserClient, resetBrowserClientSingleton } from './client'

describe('createBrowserClient', () => {
  beforeEach(() => {
    resetBrowserClientSingleton()
    createClientMock.mockClear()
  })

  it('returns the same instance on repeated calls', () => {
    const a = createBrowserClient({
      url: 'https://example.supabase.co',
      key: 'anon-key',
    })
    const b = createBrowserClient({
      url: 'https://example.supabase.co',
      key: 'anon-key',
    })
    expect(a).toBe(b)
    expect(createClientMock).toHaveBeenCalledTimes(1)
  })

  it('returns injected client without touching singleton', () => {
    const injected = { kind: 'injected' } as unknown as import('@supabase/supabase-js').SupabaseClient
    const a = createBrowserClient({ client: injected })
    const b = createBrowserClient({
      url: 'https://example.supabase.co',
      key: 'anon-key',
    })
    expect(a).toBe(injected)
    expect(b).not.toBe(injected)
    expect(createClientMock).toHaveBeenCalledTimes(1)
  })
})