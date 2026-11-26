create or replace function public.revoke_viewer(p_member_id uuid)
returns public.tracker_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.tracker_members;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  update public.tracker_members tm
  set status = 'revoked',
      updated_at = now()
  where tm.id = p_member_id
    and tm.tracker_owner_id = v_uid
    and tm.status in ('pending', 'active')
  returning * into v_row;

  if not found then
    raise exception 'member not found or already revoked';
  end if;

  return v_row;
end;
$$;

grant execute on function public.revoke_viewer(uuid) to authenticated;