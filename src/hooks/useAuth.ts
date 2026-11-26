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
  mode: 'player' | 'viewer'
  userId: string
  /** Active viewer memberships (excluding own tracker). */
  viewerOwnerIds: string[]
  /** Whose sessions the UI focuses on. */
  focusedTrackerOwnerId: string
}

export function roleModeForFocus(userId: string, focusedTrackerOwnerId: string): 'player' | 'viewer' {
  return focusedTrackerOwnerId === userId ? 'player' : 'viewer'
}

export type UseAuthValue = {
  user: AuthUser | null
  loading: boolean
  configured: boolean
  signInWithMagicLink: (email: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  roleContext: RoleContext | null
  setFocusedTrackerOwnerId: (ownerId: string) => void
  refreshTrackerMemberships: () => Promise<void>
  /** Set when bind_pending_invites fails after login; non-fatal */
  inviteBindWarning: string | null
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
    return {
      mode: 'player',
      userId,
      viewerOwnerIds: [],
      focusedTrackerOwnerId: userId,
    }
  }

  const viewerOwnerIds = (data ?? [])
    .map((row) => row.tracker_owner_id as string)
    .filter((ownerId) => ownerId !== userId)

  return {
    mode: 'player',
    userId,
    viewerOwnerIds,
    focusedTrackerOwnerId: userId,
  }
}

export async function bindPendingInvites(client: SupabaseClient): Promise<string | null> {
  const { error } = await client.rpc('bind_pending_invites')
  if (error) {
    console.warn('bind_pending_invites:', error.message)
    return error.message
  }
  return null
}

export type AuthenticatedSessionResult = {
  roleContext: RoleContext
  inviteBindWarning: string | null
}

export async function handleAuthenticatedSession(
  client: SupabaseClient,
  user: AuthUser,
): Promise<AuthenticatedSessionResult> {
  const inviteBindWarning = await bindPendingInvites(client)
  const roleContext = await resolveRoleContext(client, user.id)
  return { roleContext, inviteBindWarning }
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
  const [viewerOwnerIds, setViewerOwnerIds] = useState<string[]>([])
  const [focusedTrackerOwnerId, setFocusedTrackerOwnerId] = useState('')
  const [inviteBindWarning, setInviteBindWarning] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const configured = isConfigured()

  useEffect(() => {
    if (!configured) {
      setLoading(false)
      setUser(null)
      setViewerOwnerIds([])
      setFocusedTrackerOwnerId('')
      setInviteBindWarning(null)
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
        setViewerOwnerIds([])
        setFocusedTrackerOwnerId('')
        setInviteBindWarning(null)
        return
      }
      const { roleContext: ctx, inviteBindWarning: bindWarning } = await handleAuthenticatedSession(
        client,
        nextUser,
      )
      if (active) {
        setViewerOwnerIds(ctx.viewerOwnerIds)
        setFocusedTrackerOwnerId(ctx.focusedTrackerOwnerId)
        setInviteBindWarning(bindWarning)
      }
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
    setViewerOwnerIds([])
    setFocusedTrackerOwnerId('')
    setInviteBindWarning(null)
  }, [getClient])

  const refreshTrackerMemberships = useCallback(async () => {
    const client = getClient()
    if (!client || !user) return
    const ctx = await resolveRoleContext(client, user.id)
    setViewerOwnerIds(ctx.viewerOwnerIds)
  }, [getClient, user])

  const setFocusedTrackerOwnerIdStable = useCallback((ownerId: string) => {
    setFocusedTrackerOwnerId(ownerId)
  }, [])

  const roleContext: RoleContext | null = useMemo(() => {
    if (!user) return null
    const focus = focusedTrackerOwnerId || user.id
    return {
      userId: user.id,
      viewerOwnerIds,
      focusedTrackerOwnerId: focus,
      mode: roleModeForFocus(user.id, focus),
    }
  }, [user, viewerOwnerIds, focusedTrackerOwnerId])

  return useMemo(
    () => ({
      user,
      loading,
      configured,
      signInWithMagicLink,
      signOut,
      roleContext,
      setFocusedTrackerOwnerId: setFocusedTrackerOwnerIdStable,
      refreshTrackerMemberships,
      inviteBindWarning,
    }),
    [
      user,
      loading,
      configured,
      signInWithMagicLink,
      signOut,
      roleContext,
      setFocusedTrackerOwnerIdStable,
      refreshTrackerMemberships,
      inviteBindWarning,
    ],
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