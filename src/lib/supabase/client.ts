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

export type CreateSyncClientOptions = {
  url?: string
  key?: string
  client?: SupabaseRpcClient
}

export function createSyncClient(options: CreateSyncClientOptions = {}): SupabaseRpcClient | null {
  if (options.client) return options.client

  const url = options.url ?? import.meta.env.VITE_SUPABASE_URL
  const key = options.key ?? import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return null

  return wrapSupabaseClient(createClient(url, key))
}