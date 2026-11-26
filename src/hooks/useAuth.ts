import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createBrowserClient, isSupabaseConfigured } from '../lib/supabase/client'

export type AuthUser = {
  id: string
  email?: string
}

export type RoleContext = {
  /** Whose sessions the UI focuses on in V1 */
  focusOwnerId: string
  focusRole: 'player' | 'viewer'
  /** Active viewer memberships (excluding own tracker). Task 10: pick focus tracker / switch UI */
  viewerOwnerIds: string[]
}

export type UseAuthValue = {
  user: AuthUser | null
  loading: boolean
  configured: boolean
  signInWithMagicLink: (email: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  roleContext: RoleContext | null
}

export function toAuthUser(user: User): AuthUser {
  return { id: user.id, email: user.email ?? undefined }
}

/** Default V1: Player on own tracker. Viewer list filled for Task 10 focus switching. */
export async function resolveRoleContext(
  client: SupabaseClient,
  userId: string,
): Promise<RoleContext> {
  const { data, error } = await client
    .from('tracker_members')
    .select('tracker_owner_id')
    .eq('member_user_id', userId)
    .eq('status', 'active')

  if (error) {
    return { focusOwnerId: userId, focusRole: 'player', viewerOwnerIds: [] }
  }

  const viewerOwnerIds = (data ?? [])
    .map((row) => row.tracker_owner_id as string)
    .filter((ownerId) => ownerId !== userId)

  return {
    focusOwnerId: userId,
    focusRole: 'player',
    viewerOwnerIds,
  }
}

export async function bindPendingInvites(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('bind_pending_invites')
  if (error) {
    console.warn('bind_pending_invites:', error.message)
  }
}

export async function handleAuthenticatedSession(
  client: SupabaseClient,
  user: AuthUser,
): Promise<RoleContext> {
  await bindPendingInvites(client)
  return resolveRoleContext(client, user.id)
}

export type AuthRuntimeOptions = {
  getClient?: () => SupabaseClient | null
  isConfigured?: () => boolean
}

const AuthContext = createContext<UseAuthValue | null>(null)

function useAuthState(runtime: AuthRuntimeOptions = {}): UseAuthValue {
  const getClient = runtime.getClient ?? createBrowserClient
  const isConfigured = runtime.isConfigured ?? (() => isSupabaseConfigured())

  const [user, setUser] = useState<AuthUser | null>(null)
  const [roleContext, setRoleContext] = useState<RoleContext | null>(null)
  const [loading, setLoading] = useState(true)
  const configured = isConfigured()

  useEffect(() => {
    if (!configured) {
      setLoading(false)
      setUser(null)
      setRoleContext(null)
      return
    }

    const client = getClient()
    if (!client) {
      setLoading(false)
      return
    }

    let active = true

    const applySession = async (nextUser: AuthUser | null) => {
      if (!active) return
      setUser(nextUser)
      if (!nextUser) {
        setRoleContext(null)
        return
      }
      const ctx = await handleAuthenticatedSession(client, nextUser)
      if (active) setRoleContext(ctx)
    }

    void client.auth.getSession().then(({ data }) => {
      const sessionUser = data.session?.user
      void applySession(sessionUser ? toAuthUser(sessionUser) : null).finally(() => {
        if (active) setLoading(false)
      })
    })

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user
      void applySession(sessionUser ? toAuthUser(sessionUser) : null)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [configured, getClient])

  const signInWithMagicLink = useCallback(
    async (email: string) => {
      const client = getClient()
      if (!client) {
        return { error: 'Supabase is not configured.' }
      }
      const trimmed = email.trim()
      if (!trimmed) {
        return { error: 'Enter your email.' }
      }
      const { error } = await client.auth.signInWithOtp({
        email: trimmed,
        options: { emailRedirectTo: window.location.origin },
      })
      return { error: error?.message ?? null }
    },
    [getClient],
  )

  const signOut = useCallback(async () => {
    const client = getClient()
    if (!client) return
    await client.auth.signOut()
    setUser(null)
    setRoleContext(null)
  }, [getClient])

  return useMemo(
    () => ({
      user,
      loading,
      configured,
      signInWithMagicLink,
      signOut,
      roleContext,
    }),
    [user, loading, configured, signInWithMagicLink, signOut, roleContext],
  )
}

export type AuthProviderProps = {
  children: ReactNode
  runtime?: AuthRuntimeOptions
}

export function AuthProvider({ children, runtime }: AuthProviderProps) {
  const value = useAuthState(runtime)
  return createElement(AuthContext.Provider, { value }, children)
}

export function useAuth(): UseAuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}