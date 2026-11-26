# Task 5 report

## Important findings — remediated (2026-11-26)

1. **Singleton browser Supabase client** — `createBrowserClient` memoizes one `SupabaseClient` per app load; tests in `src/lib/supabase/client.test.ts`.
2. **Role focus V1** — `resolveRoleContext` returns `mode: 'player'`, `userId`, `focusedTrackerOwnerId` (self), and `viewerOwnerIds` from active `tracker_members` rows where `member_user_id = auth user` (excluding self as viewer target).
3. **bind_pending_invites visibility** — failures set `inviteBindWarning` on `useAuth` (still `console.warn`); cleared on sign-out / no session.

Tests: `npm test -- --run` — 33 passed.