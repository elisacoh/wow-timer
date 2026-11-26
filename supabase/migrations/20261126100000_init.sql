-- WoW Timer: initial schema, RLS, RPCs, Realtime publication

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 1,
  needs_review boolean not null default false,
  constraint sessions_ended_after_start check (
    ended_at is null or ended_at >= started_at
  )
);

create unique index unique_active_session on public.sessions (user_id)
where ended_at is null and deleted_at is null;

create index sessions_user_updated_at_idx on public.sessions (user_id, updated_at);

create table public.tracker_members (
  id uuid primary key default gen_random_uuid(),
  tracker_owner_id uuid not null references auth.users (id) on delete cascade,
  member_user_id uuid references auth.users (id) on delete set null,
  invited_email text not null,
  role text not null default 'viewer' check (role = 'viewer'),
  status text not null default 'pending' check (status in ('pending', 'active', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index tracker_members_owner_email_open_idx on public.tracker_members (
  tracker_owner_id,
  lower(invited_email)
)
where status in ('pending', 'active');

create index tracker_members_member_user_id_idx on public.tracker_members (member_user_id)
where status = 'active';

-- ---------------------------------------------------------------------------
-- Triggers: updated_at
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger sessions_set_updated_at
before update on public.sessions
for each row
execute function public.set_updated_at();

create trigger tracker_members_set_updated_at
before update on public.tracker_members
for each row
execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.current_user_email()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select email from auth.users where id = auth.uid();
$$;

create or replace function public.is_viewer_of(p_owner_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.tracker_members tm
    where tm.tracker_owner_id = p_owner_id
      and tm.member_user_id = auth.uid()
      and tm.status = 'active'
  );
$$;

create or replace function public.sessions_overlap(
  a_start timestamptz,
  a_end timestamptz,
  b_start timestamptz,
  b_end timestamptz
)
returns boolean
language sql
immutable
as $$
  select a_start < coalesce(b_end, 'infinity'::timestamptz)
    and b_start < coalesce(a_end, 'infinity'::timestamptz);
$$;

create or replace function public.flag_session_needs_review(p_id uuid)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.sessions;
begin
  update public.sessions
  set needs_review = true,
      updated_at = now()
  where id = p_id
    and user_id = auth.uid()
    and deleted_at is null
  returning * into v_row;

  if not found then
    raise exception 'session not found or not owned';
  end if;

  return v_row;
end;
$$;

create or replace function public.get_active_session(p_user_id uuid)
returns public.sessions
language sql
stable
security definer
set search_path = public
as $$
  select s.*
  from public.sessions s
  where s.user_id = p_user_id
    and s.ended_at is null
    and s.deleted_at is null
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.start_session(
  p_id uuid,
  p_started_at timestamptz
)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_active public.sessions;
  v_row public.sessions;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into v_active
  from public.sessions
  where user_id = v_uid
    and ended_at is null
    and deleted_at is null
  limit 1
  for update;

  if found then
    return v_active;
  end if;

  begin
    insert into public.sessions (id, user_id, started_at)
    values (p_id, v_uid, p_started_at)
  returning * into v_row;
  exception
    when unique_violation then
      select * into v_active
      from public.sessions
      where user_id = v_uid
        and ended_at is null
        and deleted_at is null
      limit 1;
      return v_active;
  end;

  return v_row;
end;
$$;

create or replace function public.stop_session(
  p_id uuid,
  p_ended_at timestamptz,
  p_version int
)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.sessions;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into v_row
  from public.sessions
  where id = p_id
    and user_id = v_uid
    and deleted_at is null
  for update;

  if not found then
    raise exception 'session not found';
  end if;

  if v_row.version is distinct from p_version then
    return public.flag_session_needs_review(p_id);
  end if;

  if p_ended_at < v_row.started_at then
    raise exception 'ended_at must be >= started_at';
  end if;

  update public.sessions
  set ended_at = p_ended_at,
      version = version + 1,
      updated_at = now()
  where id = p_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.upsert_session(
  p_id uuid,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_version int default null
)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.sessions;
  v_active public.sessions;
  v_overlap boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  if p_ended_at is not null and p_ended_at < p_started_at then
    raise exception 'ended_at must be >= started_at';
  end if;

  select * into v_row
  from public.sessions
  where id = p_id
    and user_id = v_uid
  for update;

  if found then
    if v_row.deleted_at is not null then
      raise exception 'cannot upsert a deleted session';
    end if;

    if v_row.version is distinct from p_version then
      return public.flag_session_needs_review(p_id);
    end if;

    if p_ended_at is null then
      select * into v_active
      from public.sessions
      where user_id = v_uid
        and ended_at is null
        and deleted_at is null
        and id <> p_id
      limit 1;

      if found then
        return public.flag_session_needs_review(p_id);
      end if;
    end if;

    update public.sessions
    set started_at = p_started_at,
        ended_at = p_ended_at,
        version = version + 1,
        needs_review = false,
        updated_at = now()
    where id = p_id
    returning * into v_row;
  else
    if p_ended_at is null then
      select * into v_active
      from public.sessions
      where user_id = v_uid
        and ended_at is null
        and deleted_at is null
      limit 1;

      if found then
        return v_active;
      end if;
    end if;

    begin
      insert into public.sessions (id, user_id, started_at, ended_at)
      values (p_id, v_uid, p_started_at, p_ended_at)
      returning * into v_row;
    exception
      when unique_violation then
        if p_ended_at is null then
          select * into v_active
          from public.sessions
          where user_id = v_uid
            and ended_at is null
            and deleted_at is null
          limit 1;
          return v_active;
        end if;
        raise;
    end;
  end if;

  select exists (
    select 1
    from public.sessions other
    where other.user_id = v_uid
      and other.deleted_at is null
      and other.id <> v_row.id
      and public.sessions_overlap(
        v_row.started_at,
        v_row.ended_at,
        other.started_at,
        other.ended_at
      )
  )
  into v_overlap;

  if v_overlap then
    update public.sessions
    set needs_review = true,
        updated_at = now()
    where id = v_row.id
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

create or replace function public.soft_delete_session(
  p_id uuid,
  p_version int
)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.sessions;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into v_row
  from public.sessions
  where id = p_id
    and user_id = v_uid
    and deleted_at is null
  for update;

  if not found then
    raise exception 'session not found';
  end if;

  if v_row.version is distinct from p_version then
    return public.flag_session_needs_review(p_id);
  end if;

  update public.sessions
  set deleted_at = now(),
      version = version + 1,
      updated_at = now()
  where id = p_id
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.invite_viewer(p_email text)
returns public.tracker_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(trim(p_email));
  v_row public.tracker_members;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  if v_email is null or v_email = '' then
    raise exception 'email required';
  end if;

  if v_email = lower(coalesce(public.current_user_email(), '')) then
    raise exception 'cannot invite yourself';
  end if;

  select * into v_row
  from public.tracker_members
  where tracker_owner_id = v_uid
    and lower(invited_email) = v_email
    and status in ('pending', 'active')
  limit 1
  for update;

  if found then
    return v_row;
  end if;

  select * into v_row
  from public.tracker_members
  where tracker_owner_id = v_uid
    and lower(invited_email) = v_email
    and status = 'revoked'
  limit 1
  for update;

  if found then
    update public.tracker_members
    set status = 'pending',
        member_user_id = null,
        updated_at = now()
    where id = v_row.id
    returning * into v_row;
    return v_row;
  end if;

  insert into public.tracker_members (
    tracker_owner_id,
    invited_email,
    role,
    status
  )
  values (v_uid, v_email, 'viewer', 'pending')
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.bind_pending_invites()
returns setof public.tracker_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  v_email := lower(coalesce(public.current_user_email(), ''));
  if v_email = '' then
    return;
  end if;

  return query
  update public.tracker_members tm
  set member_user_id = v_uid,
      status = 'active',
      updated_at = now()
  where lower(tm.invited_email) = v_email
    and tm.status = 'pending'
    and (tm.member_user_id is null or tm.member_user_id = v_uid)
  returning *;
end;
$$;

create or replace function public.reconcile_sessions(p_since timestamptz default null)
returns setof public.sessions
language sql
stable
security invoker
set search_path = public
as $$
  select s.*
  from public.sessions s
  where (
    s.user_id = auth.uid()
    or public.is_viewer_of(s.user_id)
  )
  and (p_since is null or s.updated_at >= p_since)
  order by s.updated_at asc;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.sessions enable row level security;
alter table public.tracker_members enable row level security;

create policy sessions_owner_select on public.sessions
for select
to authenticated
using (user_id = auth.uid());

create policy sessions_viewer_select on public.sessions
for select
to authenticated
using (public.is_viewer_of(user_id));

create policy tracker_members_owner_select on public.tracker_members
for select
to authenticated
using (tracker_owner_id = auth.uid());

create policy tracker_members_member_select on public.tracker_members
for select
to authenticated
using (member_user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;

grant select on public.sessions to authenticated;
grant select on public.tracker_members to authenticated;

revoke insert, update, delete on public.sessions from authenticated, anon;
revoke insert, update, delete on public.tracker_members from authenticated, anon;

grant execute on function public.start_session(uuid, timestamptz) to authenticated;
grant execute on function public.stop_session(uuid, timestamptz, int) to authenticated;
grant execute on function public.upsert_session(uuid, timestamptz, timestamptz, int) to authenticated;
grant execute on function public.soft_delete_session(uuid, int) to authenticated;
grant execute on function public.invite_viewer(text) to authenticated;
grant execute on function public.bind_pending_invites() to authenticated;
grant execute on function public.reconcile_sessions(timestamptz) to authenticated;
grant execute on function public.is_viewer_of(uuid) to authenticated;

revoke all on function public.set_updated_at() from public;
revoke all on function public.current_user_email() from public;
revoke all on function public.flag_session_needs_review(uuid) from public;
revoke all on function public.get_active_session(uuid) from public;
revoke all on function public.sessions_overlap(timestamptz, timestamptz, timestamptz, timestamptz) from public;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.sessions;