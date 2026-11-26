-- Remove unused SECURITY DEFINER RPC exposed to API clients.

drop function if exists public.get_active_session(uuid);

revoke execute on function public.current_user_email() from anon, authenticated;
revoke execute on function public.flag_session_needs_review(uuid) from anon, authenticated;
revoke execute on function public.set_updated_at() from anon, authenticated;
revoke execute on function public.sessions_overlap(timestamptz, timestamptz, timestamptz, timestamptz)
  from anon, authenticated;