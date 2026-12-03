-- 038_coproduction_core.sql
-- Co-production spaces, phase 1: spaces, members and roles, join requests and
-- invitations, discussions (threads + replies), and documents (private
-- storage with versions).
--
-- Plan: co-production spaces (signed off 03/12/2026). Spaces belong to a
-- network (networks[] like tribes); the lived experience version launches
-- first, the carers version reuses the same tables behind its own switch.
--
-- Launch switches (both OFF): coproduction_enabled (lived experience) and
-- coproduction_carers_enabled (carers). While a switch is off, only
-- moderators can create or see spaces in that network, so the team can test.
--
-- Who can start a space: moderators; in the lived experience network also
-- peer supporters (profiles.is_peer_supporter). Carer Supporters later.
-- Roles: facilitator (runs the space), contributor (takes part), observer
-- (reads and attends, can't add content).

-- ─────────────────────────────────────────────────────────────
-- 1) Launch switches
-- ─────────────────────────────────────────────────────────────
insert into public.app_config (key, value) values
  ('coproduction_enabled',        'false'),
  ('coproduction_carers_enabled', 'false')
on conflict (key) do nothing;

-- Is co-production open for any of these networks?
create or replace function public.copro_open(p_networks public.network_kind[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select ('lived_experience' = any (p_networks) and public.app_flag('coproduction_enabled'))
      or ('carers'           = any (p_networks) and public.app_flag('coproduction_carers_enabled'));
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Spaces and members
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_spaces (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(trim(title)) between 3 and 80),
  purpose     text check (purpose is null or char_length(purpose) <= 1000),
  networks    public.network_kind[] not null default '{lived_experience}',
  visibility  text not null default 'listed'  check (visibility in ('listed', 'unlisted')),
  join_mode   text not null default 'request' check (join_mode  in ('request', 'invite')),
  created_by  uuid not null references public.profiles(id) on delete cascade,
  is_hidden   boolean not null default false,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists copro_spaces_networks_idx on public.copro_spaces using gin (networks);

create table if not exists public.copro_members (
  space_id  uuid not null references public.copro_spaces(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  role      text not null default 'contributor' check (role in ('facilitator', 'contributor', 'observer')),
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
create index if not exists copro_members_user_idx on public.copro_members (user_id);

alter table public.copro_spaces  enable row level security;
alter table public.copro_members enable row level security;

-- Helpers (security definer so policies can use them without recursion)
create or replace function public.copro_role(p_space uuid, p_uid uuid default auth.uid())
returns text
language sql
stable
security definer
set search_path = public
as $$
  select m.role
    from public.copro_members m
    join public.copro_spaces s on s.id = m.space_id
   where m.space_id = p_space and m.user_id = p_uid
     and not s.is_hidden
     and public.can_see_space(p_uid, s.networks);
$$;

create or replace function public.is_copro_member(p_space uuid, p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copro_role(p_space, p_uid) is not null;
$$;

-- Facilitators and contributors can add content to a live (not archived) space
create or replace function public.copro_can_write(p_space uuid, p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copro_role(p_space, p_uid) in ('facilitator', 'contributor')
     and exists (select 1 from public.copro_spaces where id = p_space and archived_at is null);
$$;

create or replace function public.copro_is_facilitator(p_space uuid, p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copro_role(p_space, p_uid) = 'facilitator';
$$;

create or replace function public.can_start_copro_space(p_uid uuid, p_network public.network_kind)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.in_network(p_uid, p_network)
     and (
       public.is_moderator(p_uid)
       or (p_network = 'lived_experience'
           and public.copro_open(array[p_network])
           and exists (select 1 from public.profiles where id = p_uid and is_peer_supporter))
     );
$$;

grant execute on function public.copro_open(public.network_kind[])                to authenticated;
grant execute on function public.copro_role(uuid, uuid)                           to authenticated;
grant execute on function public.is_copro_member(uuid, uuid)                      to authenticated;
grant execute on function public.copro_can_write(uuid, uuid)                      to authenticated;
grant execute on function public.copro_is_facilitator(uuid, uuid)                 to authenticated;
grant execute on function public.can_start_copro_space(uuid, public.network_kind) to authenticated;

-- Facilitators edit their space's details; creating goes through the RPC
drop policy if exists "copro_spaces_update" on public.copro_spaces;
create policy "copro_spaces_update" on public.copro_spaces
  for update to authenticated
  using (public.copro_is_facilitator(id))
  with check (public.copro_is_facilitator(id));

-- Only moderators may change networks, created_by or the hidden flag
create or replace function public.copro_spaces_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_moderator(auth.uid())
     and (new.networks is distinct from old.networks
          or new.created_by is distinct from old.created_by
          or new.is_hidden is distinct from old.is_hidden) then
    raise exception 'Only moderators can change that' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists copro_spaces_guard on public.copro_spaces;
create trigger copro_spaces_guard
  before update on public.copro_spaces
  for each row execute function public.copro_spaces_guard();

-- Members of a space can see who else is in it
drop policy if exists "copro_members_select" on public.copro_members;
create policy "copro_members_select" on public.copro_members
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or public.is_copro_member(space_id)
  );

-- You can leave a space yourself (the leave RPC keeps at least one facilitator)
-- All other membership changes go through RPCs.

-- Members must belong to the space's network (covers the RPCs as well)
create or replace function public.copro_members_network_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_networks public.network_kind[];
begin
  select networks into v_networks from public.copro_spaces where id = new.space_id;
  if v_networks is null or not public.can_see_space(new.user_id, v_networks) then
    raise exception 'Members must belong to the space''s network' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists copro_members_network_check on public.copro_members;
create trigger copro_members_network_check
  before insert on public.copro_members
  for each row execute function public.copro_members_network_check();

-- Leaving a network removes you from its co-production spaces
create or replace function public.network_memberships_leave_copro()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('left', 'suspended') and old.status = 'active' then
    delete from public.copro_members m
     using public.copro_spaces s
     where m.space_id = s.id and m.user_id = new.user_id
       and new.network = any (s.networks)
       and not public.can_see_space(new.user_id, s.networks);
  end if;
  return new;
end;
$$;
drop trigger if exists network_memberships_leave_copro on public.network_memberships;
create trigger network_memberships_leave_copro
  after update of status on public.network_memberships
  for each row execute function public.network_memberships_leave_copro();

-- ─────────────────────────────────────────────────────────────
-- 3) Join requests and invitations (same two-way model as tribe_requests)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_requests (
  id           uuid primary key default gen_random_uuid(),
  space_id     uuid not null references public.copro_spaces(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade, -- prospective member
  initiated_by uuid not null references public.profiles(id) on delete cascade,
  role         text not null default 'contributor' check (role in ('facilitator', 'contributor', 'observer')),
  message      text check (message is null or char_length(message) <= 500),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at   timestamptz not null default now()
);
create unique index if not exists copro_requests_one_pending
  on public.copro_requests (space_id, user_id) where status = 'pending';

alter table public.copro_requests enable row level security;

drop policy if exists "copro_requests_select" on public.copro_requests;
create policy "copro_requests_select" on public.copro_requests
  for select to authenticated using (
    user_id = auth.uid()
    or initiated_by = auth.uid()
    or public.copro_is_facilitator(space_id)
    or public.is_moderator(auth.uid())
  );
-- Inserts and status changes go through the RPCs below.

-- Spaces: members, moderators, and (for listed spaces in an open network)
-- anyone in that network. People with a pending invitation can see it too.
drop policy if exists "copro_spaces_select" on public.copro_spaces;
create policy "copro_spaces_select" on public.copro_spaces
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or public.is_copro_member(id)
    or (
      not is_hidden
      and public.can_see_space(auth.uid(), networks)
      and public.copro_open(networks)
      and (
        (visibility = 'listed' and archived_at is null)
        or exists (select 1 from public.copro_requests r
                    where r.space_id = copro_spaces.id and r.user_id = auth.uid()
                      and r.status = 'pending')
      )
    )
  );

create or replace function public.request_copro_space(p_space uuid, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_space public.copro_spaces%rowtype;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in to continue' using errcode = '42501'; end if;
  select * into v_space from public.copro_spaces where id = p_space;
  if v_space.id is null or v_space.is_hidden or v_space.archived_at is not null
     or not public.can_see_space(v_uid, v_space.networks)
     or not (public.copro_open(v_space.networks) or public.is_moderator(v_uid)) then
    raise exception 'This space isn''t available' using errcode = '42501';
  end if;
  if v_space.join_mode <> 'request' then
    raise exception 'This space is invite-only' using errcode = '42501';
  end if;
  if public.is_copro_member(p_space, v_uid) then
    raise exception 'You''re already a member' using errcode = '22023';
  end if;

  insert into public.copro_requests (space_id, user_id, initiated_by, message)
  values (p_space, v_uid, v_uid, nullif(trim(p_message), ''))
  returning id into v_id;

  -- Tell the facilitators
  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  select m.user_id, 'copro_request_received', v_uid, 'copro_space', p_space,
         jsonb_build_object('space_title', v_space.title, 'request_id', v_id)
    from public.copro_members m
   where m.space_id = p_space and m.role = 'facilitator';

  return v_id;
end;
$$;

create or replace function public.invite_to_copro_space(p_space uuid, p_user uuid, p_role text default 'contributor')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_space public.copro_spaces%rowtype;
  v_id uuid;
begin
  if not public.copro_is_facilitator(p_space, v_uid) then
    raise exception 'Only facilitators can invite people' using errcode = '42501';
  end if;
  if p_role not in ('facilitator', 'contributor', 'observer') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  select * into v_space from public.copro_spaces where id = p_space;
  if not public.can_see_space(p_user, v_space.networks) or public.is_blocked(v_uid, p_user) then
    raise exception 'That person can''t be invited to this space' using errcode = '42501';
  end if;
  if public.is_copro_member(p_space, p_user) then
    raise exception 'They''re already a member' using errcode = '22023';
  end if;

  insert into public.copro_requests (space_id, user_id, initiated_by, role)
  values (p_space, p_user, v_uid, p_role)
  returning id into v_id;

  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  values (p_user, 'copro_invitation', v_uid, 'copro_space', p_space,
          jsonb_build_object('space_title', v_space.title, 'request_id', v_id));
  return v_id;
end;
$$;

-- Facilitators accept requests; invitees accept invitations
create or replace function public.respond_copro_request(p_request uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  r public.copro_requests%rowtype;
  v_title text;
begin
  select * into r from public.copro_requests where id = p_request and status = 'pending';
  if r.id is null then raise exception 'Request not found or already answered'; end if;

  -- A join request is answered by a facilitator; an invitation by the invitee
  if r.initiated_by = r.user_id then
    if not public.copro_is_facilitator(r.space_id, v_uid) then
      raise exception 'Only facilitators can answer join requests' using errcode = '42501';
    end if;
  elsif r.user_id <> v_uid then
    raise exception 'Only the person invited can answer an invitation' using errcode = '42501';
  end if;

  update public.copro_requests
     set status = case when p_accept then 'accepted' else 'declined' end
   where id = p_request;

  if p_accept then
    insert into public.copro_members (space_id, user_id, role)
    values (r.space_id, r.user_id, r.role)
    on conflict (space_id, user_id) do nothing;

    select title into v_title from public.copro_spaces where id = r.space_id;
    if r.initiated_by = r.user_id then
      insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
      values (r.user_id, 'copro_accepted', v_uid, 'copro_space', r.space_id,
              jsonb_build_object('space_title', v_title));
    end if;
  end if;
end;
$$;

create or replace function public.cancel_copro_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.copro_requests set status = 'cancelled'
   where id = p_request and status = 'pending' and initiated_by = auth.uid();
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4) Creating spaces, roles, leaving
-- ─────────────────────────────────────────────────────────────
create or replace function public.create_copro_space(
  p_title      text,
  p_purpose    text default null,
  p_network    public.network_kind default 'lived_experience',
  p_visibility text default 'listed',
  p_join_mode  text default 'request'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then raise exception 'Sign in to continue' using errcode = '42501'; end if;
  if not public.can_start_copro_space(v_uid, p_network) then
    raise exception 'Only peer supporters and moderators can start a co-production space'
      using errcode = '42501';
  end if;

  insert into public.copro_spaces (title, purpose, networks, visibility, join_mode, created_by)
  values (trim(p_title), nullif(trim(p_purpose), ''), array[p_network], p_visibility, p_join_mode, v_uid)
  returning id into v_id;

  insert into public.copro_members (space_id, user_id, role) values (v_id, v_uid, 'facilitator');

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'copro_space_created', 'copro_space', v_id, jsonb_build_object('network', p_network));
  return v_id;
end;
$$;

create or replace function public.set_copro_member_role(p_space uuid, p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.copro_is_facilitator(p_space) then
    raise exception 'Only facilitators can change roles' using errcode = '42501';
  end if;
  if p_role not in ('facilitator', 'contributor', 'observer') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if p_role <> 'facilitator'
     and (select role from public.copro_members where space_id = p_space and user_id = p_user) = 'facilitator'
     and (select count(*) from public.copro_members where space_id = p_space and role = 'facilitator') <= 1 then
    raise exception 'A space needs at least one facilitator' using errcode = '22023';
  end if;
  update public.copro_members set role = p_role where space_id = p_space and user_id = p_user;
end;
$$;

-- Leave yourself, or (as a facilitator) remove someone
create or replace function public.remove_copro_member(p_space uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if p_user <> v_uid and not public.copro_is_facilitator(p_space, v_uid)
     and not public.is_moderator(v_uid) then
    raise exception 'Only facilitators can remove people' using errcode = '42501';
  end if;
  if (select role from public.copro_members where space_id = p_space and user_id = p_user) = 'facilitator'
     and (select count(*) from public.copro_members where space_id = p_space and role = 'facilitator') <= 1
     and (select count(*) from public.copro_members where space_id = p_space) > 1 then
    raise exception 'Make someone else a facilitator first' using errcode = '22023';
  end if;
  delete from public.copro_members where space_id = p_space and user_id = p_user;
end;
$$;

grant execute on function public.request_copro_space(uuid, text)                          to authenticated;
grant execute on function public.invite_to_copro_space(uuid, uuid, text)                   to authenticated;
grant execute on function public.respond_copro_request(uuid, boolean)                      to authenticated;
grant execute on function public.cancel_copro_request(uuid)                                to authenticated;
grant execute on function public.create_copro_space(text, text, public.network_kind, text, text) to authenticated;
grant execute on function public.set_copro_member_role(uuid, uuid, text)                   to authenticated;
grant execute on function public.remove_copro_member(uuid, uuid)                           to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5) Discussions
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_threads (
  id               uuid primary key default gen_random_uuid(),
  space_id         uuid not null references public.copro_spaces(id) on delete cascade,
  author_id        uuid not null references public.profiles(id) on delete cascade,
  title            text not null check (char_length(trim(title)) between 1 and 140),
  body             text check (body is null or char_length(body) <= 5000),
  is_hidden        boolean not null default false,
  created_at       timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
create index if not exists copro_threads_space_idx on public.copro_threads (space_id, last_activity_at desc);

create table if not exists public.copro_replies (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.copro_threads(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 5000),
  is_hidden  boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists copro_replies_thread_idx on public.copro_replies (thread_id, created_at);

alter table public.copro_threads enable row level security;
alter table public.copro_replies enable row level security;

drop policy if exists "copro_threads_select" on public.copro_threads;
create policy "copro_threads_select" on public.copro_threads
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (public.is_copro_member(space_id)
        and (not is_hidden or author_id = auth.uid())
        and not public.is_blocked(auth.uid(), author_id))
  );
drop policy if exists "copro_threads_insert" on public.copro_threads;
create policy "copro_threads_insert" on public.copro_threads
  for insert to authenticated
  with check (author_id = auth.uid() and public.copro_can_write(space_id) and not is_hidden);
drop policy if exists "copro_threads_update" on public.copro_threads;
create policy "copro_threads_update" on public.copro_threads
  for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists "copro_threads_delete" on public.copro_threads;
create policy "copro_threads_delete" on public.copro_threads
  for delete to authenticated
  using (author_id = auth.uid() or public.copro_is_facilitator(space_id));

drop policy if exists "copro_replies_select" on public.copro_replies;
create policy "copro_replies_select" on public.copro_replies
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (exists (select 1 from public.copro_threads t where t.id = thread_id)
        and (not is_hidden or author_id = auth.uid())
        and not public.is_blocked(auth.uid(), author_id))
  );
drop policy if exists "copro_replies_insert" on public.copro_replies;
create policy "copro_replies_insert" on public.copro_replies
  for insert to authenticated
  with check (
    author_id = auth.uid() and not is_hidden
    and exists (select 1 from public.copro_threads t
                 where t.id = thread_id and not t.is_hidden and public.copro_can_write(t.space_id))
  );
drop policy if exists "copro_replies_update" on public.copro_replies;
create policy "copro_replies_update" on public.copro_replies
  for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists "copro_replies_delete" on public.copro_replies;
create policy "copro_replies_delete" on public.copro_replies
  for delete to authenticated
  using (author_id = auth.uid()
         or exists (select 1 from public.copro_threads t
                     where t.id = thread_id and public.copro_is_facilitator(t.space_id)));

-- Only moderators can hide or un-hide content (mod_hide_content runs as the
-- owner, so it passes); authors can't un-hide their own hidden posts.
create or replace function public.copro_hidden_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_moderator(auth.uid())
     and new.is_hidden is distinct from old.is_hidden then
    raise exception 'Only moderators can hide or restore content' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists copro_threads_hidden_guard on public.copro_threads;
create trigger copro_threads_hidden_guard
  before update on public.copro_threads
  for each row execute function public.copro_hidden_guard();
drop trigger if exists copro_replies_hidden_guard on public.copro_replies;
create trigger copro_replies_hidden_guard
  before update on public.copro_replies
  for each row execute function public.copro_hidden_guard();

-- Keep thread activity current
create or replace function public.copro_reply_touch_thread()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.copro_threads set last_activity_at = now() where id = new.thread_id;
  return new;
end;
$$;
drop trigger if exists copro_reply_touch_thread on public.copro_replies;
create trigger copro_reply_touch_thread
  after insert on public.copro_replies
  for each row execute function public.copro_reply_touch_thread();

-- Live updates for discussions
do $$ begin
  alter publication supabase_realtime add table public.copro_threads;
exception when duplicate_object then null; when undefined_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.copro_replies;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 6) Documents (private bucket, versions)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_documents (
  id              uuid primary key default gen_random_uuid(),
  space_id        uuid not null references public.copro_spaces(id) on delete cascade,
  title           text not null check (char_length(trim(title)) between 1 and 140),
  description     text check (description is null or char_length(description) <= 1000),
  current_version int  not null default 1,
  uploaded_by     uuid not null references public.profiles(id) on delete cascade,
  is_hidden       boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists copro_documents_space_idx on public.copro_documents (space_id, updated_at desc);

create table if not exists public.copro_document_versions (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references public.copro_documents(id) on delete cascade,
  version      int  not null,
  storage_path text not null,
  file_name    text not null,
  mime         text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  uploaded_by  uuid not null references public.profiles(id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (document_id, version)
);

alter table public.copro_documents         enable row level security;
alter table public.copro_document_versions enable row level security;

drop policy if exists "copro_documents_select" on public.copro_documents;
create policy "copro_documents_select" on public.copro_documents
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (public.is_copro_member(space_id)
        and (not is_hidden or uploaded_by = auth.uid())
        and not public.is_blocked(auth.uid(), uploaded_by))
  );
drop policy if exists "copro_documents_insert" on public.copro_documents;
create policy "copro_documents_insert" on public.copro_documents
  for insert to authenticated
  with check (uploaded_by = auth.uid() and public.copro_can_write(space_id) and not is_hidden);
-- Any contributor may update details or add a version; only moderators hide
drop policy if exists "copro_documents_update" on public.copro_documents;
create policy "copro_documents_update" on public.copro_documents
  for update to authenticated
  using (public.copro_can_write(space_id))
  with check (public.copro_can_write(space_id));
drop policy if exists "copro_documents_delete" on public.copro_documents;
create policy "copro_documents_delete" on public.copro_documents
  for delete to authenticated
  using (uploaded_by = auth.uid() or public.copro_is_facilitator(space_id));

create or replace function public.copro_documents_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_moderator(auth.uid())
     and (new.is_hidden is distinct from old.is_hidden
          or new.space_id is distinct from old.space_id
          or new.uploaded_by is distinct from old.uploaded_by) then
    raise exception 'Only moderators can change that' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists copro_documents_guard on public.copro_documents;
create trigger copro_documents_guard
  before update on public.copro_documents
  for each row execute function public.copro_documents_guard();

drop policy if exists "copro_document_versions_select" on public.copro_document_versions;
create policy "copro_document_versions_select" on public.copro_document_versions
  for select to authenticated using (
    exists (select 1 from public.copro_documents d where d.id = document_id)
  );
drop policy if exists "copro_document_versions_insert" on public.copro_document_versions;
create policy "copro_document_versions_insert" on public.copro_document_versions
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (select 1 from public.copro_documents d
                 where d.id = document_id and public.copro_can_write(d.space_id)
                   and storage_path like d.space_id::text || '/' || d.id::text || '/%')
  );

-- The private bucket. Paths are "<space_id>/<document_id>/<version>-<file>".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'copro-docs', 'copro-docs', false, 52428800,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg', 'image/png', 'image/webp',
    'text/plain', 'text/markdown'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- First folder of the path as a space id, or null if it isn't a uuid
create or replace function public.copro_path_space(p_name text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select case
    when (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[1])::uuid
  end;
$$;
grant execute on function public.copro_path_space(text) to authenticated;

drop policy if exists "copro_docs_read" on storage.objects;
create policy "copro_docs_read" on storage.objects
  for select to authenticated using (
    bucket_id = 'copro-docs'
    and (public.is_moderator(auth.uid()) or public.is_copro_member(public.copro_path_space(name)))
  );
drop policy if exists "copro_docs_upload" on storage.objects;
create policy "copro_docs_upload" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'copro-docs' and public.copro_can_write(public.copro_path_space(name))
  );
drop policy if exists "copro_docs_delete" on storage.objects;
create policy "copro_docs_delete" on storage.objects
  for delete to authenticated using (
    bucket_id = 'copro-docs'
    and (owner = auth.uid() or public.copro_is_facilitator(public.copro_path_space(name)))
  );

-- ─────────────────────────────────────────────────────────────
-- 7) Notifications: new kinds (same list as 025, plus co-production)
-- ─────────────────────────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in (
    'tribe_request_received',
    'tribe_invitation',
    'tribe_accepted',
    'thread_reply',
    'connection_request',
    'connection_accepted',
    'direct_message',
    'post_comment',
    'post_like',
    'media_comment',
    'media_like',
    'prompt_comment',
    'prompt_like',
    'report_received',
    'report_crisis',
    'mod_call_missed',
    'copro_request_received',
    'copro_invitation',
    'copro_accepted'
  ));

-- ─────────────────────────────────────────────────────────────
-- 8) Moderation: hiding co-production content (same as 022, plus new tables)
-- ─────────────────────────────────────────────────────────────
create or replace function public.mod_hide_content(
  p_table  text,
  p_row_id uuid,
  p_hide   boolean default true
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed_tables text[] := array[
    'posts',
    'post_comments',
    'profile_prompts',
    'profile_media',
    'media_comments',
    'prompt_comments',
    'discussion_posts',
    'copro_spaces',
    'copro_threads',
    'copro_replies',
    'copro_documents'
  ];
begin
  if not public.is_moderator(auth.uid()) then
    raise exception 'not authorised';
  end if;
  if not (p_table = any (allowed_tables)) then
    raise exception 'unknown table %', p_table;
  end if;

  if p_table = 'profile_media' then
    execute format('update public.%I set flagged = $1 where id = $2', p_table)
      using p_hide, p_row_id;
  else
    execute format('update public.%I set is_hidden = $1 where id = $2', p_table)
      using p_hide, p_row_id;
  end if;

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (
    auth.uid(),
    case when p_hide then 'content_hidden' else 'content_restored' end,
    p_table,
    p_row_id,
    jsonb_build_object()
  );
end;
$$;
