-- 031_networks_core.sql
--
-- Carers network, Phase 1 (data). Adds the idea of a "network": one account
-- can belong to the lived-experience network, the carers network, or both,
-- with a separate presence in each.
--
-- Additive only — safe to apply while the current app is live:
--   * every member who has finished onboarding gets a lived_experience
--     membership (backfill + trigger for new sign-ups)
--   * nothing here narrows what anyone can see; that happens in 032
--
-- Tables:   app_config, network_memberships, presence_carers,
--           coc_acceptances, user_blocks
-- Helpers:  app_flag, in_network, my_networks, can_see_space,
--           is_blocked, shares_network_or_discoverable

-- ─────────────────────────────────────────────────────────────
-- 1) Network enum
-- ─────────────────────────────────────────────────────────────
do $$ begin
  create type public.network_kind as enum ('lived_experience', 'carers');
exception when duplicate_object then null;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 2) Feature switches (read by everyone, changed by moderators)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.app_config (
  key        text primary key,
  value      jsonb not null default 'false'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_config enable row level security;

drop policy if exists "app_config_select" on public.app_config;
create policy "app_config_select" on public.app_config
  for select to authenticated, anon using (true);

drop policy if exists "app_config_write" on public.app_config;
create policy "app_config_write" on public.app_config
  for all to authenticated
  using (public.is_moderator(auth.uid()))
  with check (public.is_moderator(auth.uid()));

insert into public.app_config (key, value) values
  ('carers_network_enabled',  'false'),   -- carers sign-up and /carers pages
  ('bridges_enabled',         'false'),   -- shared spaces visible to both networks
  ('cross_discovery_enabled', 'false')    -- opted-in members discoverable across networks
on conflict (key) do nothing;

create or replace function public.app_flag(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select value = 'true'::jsonb from public.app_config where key = p_key), false);
$$;

grant execute on function public.app_flag(text) to authenticated, anon;

-- ─────────────────────────────────────────────────────────────
-- 3) Network memberships
-- ─────────────────────────────────────────────────────────────
create table if not exists public.network_memberships (
  user_id                 uuid not null references public.profiles(id) on delete cascade,
  network                 public.network_kind not null,
  status                  text not null default 'active'
                            check (status in ('onboarding', 'active', 'left', 'suspended')),
  onboarding_completed_at timestamptz,
  bio                     text check (bio is null or char_length(bio) <= 1000),
  -- Opt-ins, all off by default (dual members choose per network)
  discoverable_cross_network         boolean not null default false,
  bridge_opt_in                      boolean not null default false,
  reveal_membership_to_other_network boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  primary key (user_id, network)
);

create index if not exists network_memberships_network_idx
  on public.network_memberships (network) where status = 'active';

-- Helpers (security definer, so policies can call them without recursion)
create or replace function public.in_network(p_uid uuid, p_network public.network_kind)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.network_memberships
     where user_id = p_uid and network = p_network
       and status = 'active' and onboarding_completed_at is not null
  );
$$;

create or replace function public.my_networks()
returns public.network_kind[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(network), '{}')
    from public.network_memberships
   where user_id = auth.uid()
     and status = 'active' and onboarding_completed_at is not null;
$$;

-- Can p_uid see a space (Tribe, discussion room) that belongs to p_networks?
-- Single-network spaces: members of that network. Bridge spaces (more than
-- one network): members who opted into bridges, while bridges are switched on.
create or replace function public.can_see_space(p_uid uuid, p_networks public.network_kind[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.network_memberships m
     where m.user_id = p_uid
       and m.status = 'active' and m.onboarding_completed_at is not null
       and m.network = any (p_networks)
       and (cardinality(p_networks) = 1
            or (m.bridge_opt_in and public.app_flag('bridges_enabled')))
  );
$$;

grant execute on function public.in_network(uuid, public.network_kind) to authenticated;
grant execute on function public.my_networks() to authenticated;
grant execute on function public.can_see_space(uuid, public.network_kind[]) to authenticated;

alter table public.network_memberships enable row level security;

-- Read: your own rows, rows in networks you belong to, and rows a member has
-- chosen to reveal. Moderators see everything.
drop policy if exists "network_memberships_select" on public.network_memberships;
create policy "network_memberships_select" on public.network_memberships
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or network = any (public.my_networks())
    or reveal_membership_to_other_network
  );

-- Members may edit their own bio and opt-ins. Joining, leaving and
-- completing onboarding go through RPCs (033); the guard below enforces it.
drop policy if exists "network_memberships_update_own" on public.network_memberships;
create policy "network_memberships_update_own" on public.network_memberships
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.network_memberships_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.user_id is distinct from old.user_id
          or new.network is distinct from old.network
          or new.status is distinct from old.status
          or new.onboarding_completed_at is distinct from old.onboarding_completed_at
          or new.created_at is distinct from old.created_at) then
    raise exception 'Membership status can only be changed through the app''s join/leave actions'
      using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists network_memberships_guard on public.network_memberships;
create trigger network_memberships_guard
  before update on public.network_memberships
  for each row execute function public.network_memberships_guard();

-- Backfill: everyone who finished onboarding is a lived-experience member
insert into public.network_memberships (user_id, network, status, onboarding_completed_at, created_at)
select id, 'lived_experience', 'active', onboarding_completed_at, coalesce(created_at, now())
  from public.profiles
 where onboarding_completed_at is not null
on conflict (user_id, network) do nothing;

-- Keep that true for sign-ups from the current app: finishing onboarding
-- without any network membership makes you a lived-experience member.
-- (Carers onboarding creates its membership first, via RPC, so it's skipped.)
create or replace function public.profiles_default_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.onboarding_completed_at is not null
     and (tg_op = 'INSERT' or old.onboarding_completed_at is null)
     and not exists (select 1 from public.network_memberships where user_id = new.id) then
    insert into public.network_memberships (user_id, network, status, onboarding_completed_at)
    values (new.id, 'lived_experience', 'active', new.onboarding_completed_at)
    on conflict (user_id, network) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_default_membership on public.profiles;
create trigger profiles_default_membership
  after insert or update of onboarding_completed_at on public.profiles
  for each row execute function public.profiles_default_membership();

-- ─────────────────────────────────────────────────────────────
-- 4) Blocks — apply across both networks
-- ─────────────────────────────────────────────────────────────
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.user_blocks enable row level security;

drop policy if exists "user_blocks_select_own" on public.user_blocks;
create policy "user_blocks_select_own" on public.user_blocks
  for select to authenticated using (blocker_id = auth.uid());

drop policy if exists "user_blocks_insert_own" on public.user_blocks;
create policy "user_blocks_insert_own" on public.user_blocks
  for insert to authenticated with check (blocker_id = auth.uid());

drop policy if exists "user_blocks_delete_own" on public.user_blocks;
create policy "user_blocks_delete_own" on public.user_blocks
  for delete to authenticated using (blocker_id = auth.uid());

-- Carry over any connection rows marked 'blocked' (requester treated as blocker)
insert into public.user_blocks (blocker_id, blocked_id)
select requester_id, recipient_id from public.connections where status = 'blocked'
on conflict do nothing;

create or replace function public.is_blocked(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_blocks
     where (blocker_id = p_a and blocked_id = p_b)
        or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

grant execute on function public.is_blocked(uuid, uuid) to authenticated;

-- Can p_viewer see p_target's profile? Same person; or they share a network;
-- or both opted into cross-network discovery while it's switched on. Never
-- when either has blocked the other.
create or replace function public.shares_network_or_discoverable(p_viewer uuid, p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_viewer = p_target then true
    when public.is_blocked(p_viewer, p_target) then false
    else exists (
      select 1
        from public.network_memberships v
        join public.network_memberships t on t.network = v.network
       where v.user_id = p_viewer and t.user_id = p_target
         and v.status = 'active' and v.onboarding_completed_at is not null
         and t.status = 'active' and t.onboarding_completed_at is not null
    )
    or (
      public.app_flag('cross_discovery_enabled')
      and exists (select 1 from public.network_memberships
                   where user_id = p_viewer and status = 'active' and discoverable_cross_network)
      and exists (select 1 from public.network_memberships
                   where user_id = p_target and status = 'active' and discoverable_cross_network)
    )
  end;
$$;

grant execute on function public.shares_network_or_discoverable(uuid, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5) Carer presence — about the carer, never the person cared for
-- ─────────────────────────────────────────────────────────────
-- Option ids mirror lib/carers/content.ts. Free text is deliberately not
-- allowed in v1, so tags can't reveal the cared-for person's diagnosis.
create table if not exists public.presence_carers (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  caring_status   text not null check (caring_status in ('current', 'former', 'bereaved')),
  relationship    text not null check (relationship in (
                    'parent', 'partner', 'adult_child', 'sibling', 'grandparent',
                    'other_family', 'friend', 'community')),
  caring_duration text check (caring_duration in ('under_1', '1_5', '5_10', 'over_10')),
  carer_tags      text[] not null default '{}' check (carer_tags <@ array[
                    'navigating_services', 'hospital_and_sectioning', 'crisis_moments',
                    'medication_and_appointments', 'burnout', 'guilt_and_resentment',
                    'stigma_family_church', 'faith_and_caring', 'juggling_work',
                    'money_and_benefits', 'being_heard_by_professionals', 'caring_from_abroad',
                    'caring_alone', 'siblings_and_children', 'grief_and_loss', 'life_after_caring'
                  ]::text[]),
  tags_visibility visibility not null default 'public',
  age_attested_at timestamptz not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.presence_carers enable row level security;

-- Read: owner, moderators, and carers-network members ('public' = whole
-- carers network, 'tribe'/'village' = Tribe-mates, 'private' = owner only).
drop policy if exists "presence_carers_select" on public.presence_carers;
create policy "presence_carers_select" on public.presence_carers
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or (
      public.in_network(auth.uid(), 'carers')
      and not public.is_blocked(auth.uid(), user_id)
      and (tags_visibility = 'public'
           or (tags_visibility in ('tribe', 'village') and public.shares_tribe(auth.uid(), user_id)))
    )
  );

-- Owners edit their own presence after joining (joining itself is an RPC)
drop policy if exists "presence_carers_update_own" on public.presence_carers;
create policy "presence_carers_update_own" on public.presence_carers
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────
-- 6) Code of conduct acceptances (previously never stored)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.coc_acceptances (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  network         public.network_kind not null,
  version         text not null,
  clauses_visited text[] not null default '{}',
  accepted_at     timestamptz not null default now()
);

create index if not exists coc_acceptances_user_idx on public.coc_acceptances (user_id, network);

alter table public.coc_acceptances enable row level security;

drop policy if exists "coc_acceptances_select" on public.coc_acceptances;
create policy "coc_acceptances_select" on public.coc_acceptances
  for select to authenticated using (
    user_id = auth.uid() or public.is_moderator(auth.uid())
  );
-- Written only by complete_network_onboarding (033).
