import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { SupabaseRpcClient } from '../idb/queue'

export function wrapSupabaseClient(client: SupabaseClient): SupabaseRpcClient {
  return {
    async rpc(fn, args) {
      const { data, error } = await client.rpc(fn, args)
      return {
        data,
        error: error ? { message: error.message } : null,
      }
    },
  }
}

export type CreateBrowserClientOptions = {
  url?: string
  key?: string
  client?: SupabaseClient
}

export type CreateSyncClientOptions = CreateBrowserClientOptions & {
  rpcClient?: SupabaseRpcClient
}

export function isSupabaseConfigured(options: { url?: string; key?: string } = {}): boolean {
  const url = options.url ?? import.meta.env.VITE_SUPABASE_URL
  const key = options.key ?? import.meta.env.VITE_SUPABASE_ANON_KEY
  return Boolean(url && key)
}

let browserClientSingleton: SupabaseClient | null = null

/** Reset for unit tests only. */
export function resetBrowserClientSingleton(): void {
  browserClientSingleton = null
}

export function createBrowserClient(options: CreateBrowserClientOptions = {}): SupabaseClient | null {
  if (options.client) return options.client

  const url = options.url ?? import.meta.env.VITE_SUPABASE_URL
  const key = options.key ?? import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return null

  if (!browserClientSingleton) {
    browserClientSingleton = createClient(url, key)
  }
  return browserClientSingleton
}

export function createSyncClient(options: CreateSyncClientOptions = {}): SupabaseRpcClient | null {
  if (options.rpcClient) return options.rpcClient
  const browser = createBrowserClient(options)
  if (!browser) return null
  return wrapSupabaseClient(browser)
}