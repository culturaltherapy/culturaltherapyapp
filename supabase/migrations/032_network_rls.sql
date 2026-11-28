-- 032_network_rls.sql
--
-- Carers network, Phase 1 (access rules). Partitions the app by network:
-- members see profiles, Tribes, discussions and personal content only in
-- the network(s) they belong to. Requires 031.
--
-- Effect on today's members: none visible. 031 made everyone who finished
-- onboarding a lived-experience member, and all existing spaces and content
-- default to the lived-experience network. People part-way through
-- onboarding can no longer see other members (they never could in the UI).
--
-- Deferred to later migrations, with the features that need them:
--   create_tribe(p_network), report routing by network (mod_reports.network),
--   connections across networks for bridge spaces, author names in bridge
--   rooms (Phase 2).

-- ─────────────────────────────────────────────────────────────
-- 1) Network columns
-- ─────────────────────────────────────────────────────────────
-- Spaces carry a list of networks: one network = that network's space,
-- several = a bridge space (see can_see_space in 031).
alter table public.tribes
  add column if not exists networks public.network_kind[] not null default '{lived_experience}';
alter table public.discussion_rooms
  add column if not exists networks public.network_kind[] not null default '{lived_experience}';

create index if not exists tribes_networks_idx           on public.tribes           using gin (networks);
create index if not exists discussion_rooms_networks_idx on public.discussion_rooms using gin (networks);

-- Personal content belongs to the presence it was shared from.
alter table public.posts
  add column if not exists network public.network_kind not null default 'lived_experience';
alter table public.profile_prompts
  add column if not exists network public.network_kind not null default 'lived_experience';
alter table public.profile_media
  add column if not exists network public.network_kind not null default 'lived_experience';

-- Drops every SELECT (or ALL) policy on a table, so the replacements below
-- are the only ones that apply (permissive policies are OR-ed together).
create or replace function pg_temp.drop_read_policies(p_table text)
returns void language plpgsql as $$
declare pol record;
begin
  for pol in
    select policyname from pg_policies
     where schemaname = 'public' and tablename = p_table and cmd in ('SELECT', 'ALL')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, p_table);
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 2) Profiles: same network (or opted-in discovery), never if blocked
-- ─────────────────────────────────────────────────────────────
select pg_temp.drop_read_policies('profiles');
create policy "profiles_select" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or public.is_moderator(auth.uid())
    or (deactivated_at is null and public.shares_network_or_discoverable(auth.uid(), id))
  );

-- ─────────────────────────────────────────────────────────────
-- 3) Tribes and membership
-- ─────────────────────────────────────────────────────────────
select pg_temp.drop_read_policies('tribes');
create policy "tribes_select" on public.tribes
  for select to authenticated using (
    owner_id = auth.uid()
    or public.is_moderator(auth.uid())
    or public.is_tribe_member(id)
    or public.can_see_space(auth.uid(), networks)
  );

-- Creating or joining a Tribe requires being able to see it. Checked in a
-- trigger so it also covers the security-definer RPCs from 005
-- (create_tribe, accept_tribe_request), which run with the caller's auth.uid().
create or replace function public.tribes_network_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.can_see_space(new.owner_id, new.networks) then
    raise exception 'You can only create Tribes in a network you belong to'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists tribes_network_check on public.tribes;
create trigger tribes_network_check
  before insert or update of networks, owner_id on public.tribes
  for each row execute function public.tribes_network_check();

create or replace function public.tribe_members_network_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_networks public.network_kind[];
begin
  if auth.uid() is not null then
    select networks into v_networks from public.tribes where id = new.tribe_id;
    if v_networks is null or not public.can_see_space(new.user_id, v_networks) then
      raise exception 'Tribe members must belong to the Tribe''s network'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tribe_members_network_check on public.tribe_members;
create trigger tribe_members_network_check
  before insert on public.tribe_members
  for each row execute function public.tribe_members_network_check();

-- Leaving or being suspended from a network removes you from its Tribes
-- (bridge Tribes are kept while you're still in another of their networks).
create or replace function public.network_memberships_leave_tribes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('left', 'suspended') and old.status = 'active' then
    delete from public.tribe_members tm
     using public.tribes t
     where tm.tribe_id = t.id
       and tm.user_id = new.user_id
       and new.network = any (t.networks)
       and not exists (
         select 1 from public.network_memberships m
          where m.user_id = new.user_id and m.status = 'active'
            and m.network <> new.network and m.network = any (t.networks)
       )
       and t.owner_id <> new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists network_memberships_leave_tribes on public.network_memberships;
create trigger network_memberships_leave_tribes
  after update of status on public.network_memberships
  for each row execute function public.network_memberships_leave_tribes();

-- ─────────────────────────────────────────────────────────────
-- 4) Discussions: rooms by network; threads follow their room
-- ─────────────────────────────────────────────────────────────
select pg_temp.drop_read_policies('discussion_rooms');
create policy "discussion_rooms_select" on public.discussion_rooms
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or public.can_see_space(auth.uid(), networks)
  );

select pg_temp.drop_read_policies('discussion_posts');
create policy "discussion_posts_select" on public.discussion_posts
  for select to authenticated using (
    (is_hidden = false or author_id = auth.uid() or public.is_moderator(auth.uid()))
    and exists (select 1 from public.discussion_rooms r where r.id = discussion_posts.room_id)
  );

drop policy if exists "discussion_posts_insert" on public.discussion_posts;
create policy "discussion_posts_insert" on public.discussion_posts
  for insert to authenticated with check (
    author_id = auth.uid()
    and exists (select 1 from public.discussion_rooms r where r.id = discussion_posts.room_id)
  );

-- ─────────────────────────────────────────────────────────────
-- 5) Wall posts, prompts and media: viewer must share the content's network
-- ─────────────────────────────────────────────────────────────
select pg_temp.drop_read_policies('posts');
create policy "posts_select" on public.posts
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or owner_id = auth.uid()
    or (
      is_hidden = false
      and public.in_network(auth.uid(), posts.network)
      and (
        visibility = 'public'
        or (visibility = 'tribe' and public.shares_tribe(auth.uid(), posts.owner_id))
        or (visibility = 'village' and village_id is not null and public.is_tribe_member(village_id))
      )
    )
  );

-- Members can only post into a network they belong to.
create or replace function public.posts_network_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.in_network(new.owner_id, new.network) then
    raise exception 'You can only post in a network you belong to'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_network_check on public.posts;
create trigger posts_network_check
  before insert or update of network on public.posts
  for each row execute function public.posts_network_check();

select pg_temp.drop_read_policies('profile_prompts');
create policy "profile_prompts_select" on public.profile_prompts
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or user_id = auth.uid()
    or (
      is_hidden = false
      and public.in_network(auth.uid(), profile_prompts.network)
      and (
        visibility = 'public'
        or (visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id))
      )
    )
  );

select pg_temp.drop_read_policies('profile_media');
create policy "profile_media_select" on public.profile_media
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or owner_id = auth.uid()
    or (flagged = false and public.in_network(auth.uid(), profile_media.network))
  );

-- ─────────────────────────────────────────────────────────────
-- 6) Lived-experience tags: lived-experience network only
-- ─────────────────────────────────────────────────────────────
-- (029 left these readable by every member; with two networks, carers must
-- not see a dual member's lived-experience tags.)
select pg_temp.drop_read_policies('presence_lived_experience');
create policy "presence_le_select" on public.presence_lived_experience
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or (public.in_network(auth.uid(), 'lived_experience')
        and not public.is_blocked(auth.uid(), user_id))
  );

select pg_temp.drop_read_policies('lived_experience_diagnosis');
create policy "le_diagnosis_select" on public.lived_experience_diagnosis
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or (
      public.in_network(auth.uid(), 'lived_experience')
      and not public.is_blocked(auth.uid(), user_id)
      and (diagnosis_visibility = 'public'
           or (diagnosis_visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id)))
    )
  );

-- ─────────────────────────────────────────────────────────────
-- 7) Connections: only between people who can see each other
-- ─────────────────────────────────────────────────────────────
create or replace function public.connections_network_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.shares_network_or_discoverable(new.requester_id, new.recipient_id) then
    raise exception 'You can only connect with members of your network'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists connections_network_check on public.connections;
create trigger connections_network_check
  before insert on public.connections
  for each row execute function public.connections_network_check();
