-- 050: Privacy settings for profile photos/videos, and sharing them to the
-- Community Wall.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/media_privacy_wall.sql
--
--   profile_media.visibility        'public' | 'tribe' | 'private' (as wall posts)
--   profile_media.on_community_wall shown on the Community Wall (Public only)
--   profile_media.wall_shared_at    when it went on the wall (orders the wall)
--
-- Existing media keeps today's behaviour: Public, and (agreed with the team
-- 2026-12-09) shown on the Community Wall. New uploads choose; the wall is
-- off unless the member switches it on.
--
-- Also: members can only add media in a network they belong to (posts
-- already had this check). Members still onboarding can add photos to the
-- lived experience network, which /onboarding sets up.

-- ─────────────────────────────────────────────────────────────
-- 1) Columns. Existing rows go on the wall only the first time this runs.
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profile_media'
                    and column_name = 'on_community_wall') then
    alter table public.profile_media
      add column visibility text not null default 'public'
        check (visibility in ('public', 'tribe', 'private')),
      add column on_community_wall boolean not null default false,
      add column wall_shared_at timestamptz;
    update public.profile_media
       set on_community_wall = true, wall_shared_at = created_at;
  end if;
end $$;

-- Media used to be saved without a network, so it all counted as lived
-- experience. Carers-only members' photos belong to the carers network.
update public.profile_media pm
   set network = 'carers'
 where pm.network = 'lived_experience'
   and not public.in_network(pm.owner_id, 'lived_experience')
   and public.in_network(pm.owner_id, 'carers');

create index if not exists profile_media_wall_idx
  on public.profile_media (network, wall_shared_at desc)
  where on_community_wall;

-- ─────────────────────────────────────────────────────────────
-- 2) Keep the wall flag honest: only Public media can be on the wall,
--    and the wall is ordered by when it was shared.
-- ─────────────────────────────────────────────────────────────
create or replace function public.profile_media_wall_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.visibility <> 'public' then
    new.on_community_wall := false;
  end if;
  if new.on_community_wall and (tg_op = 'INSERT' or not old.on_community_wall) then
    new.wall_shared_at := now();
  end if;
  if not new.on_community_wall then
    new.wall_shared_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists profile_media_wall_guard on public.profile_media;
create trigger profile_media_wall_guard
  before insert or update of visibility, on_community_wall on public.profile_media
  for each row execute function public.profile_media_wall_guard();

-- Media only in a network you belong to (same rule as posts, 032)
create or replace function public.profile_media_network_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- During onboarding (no finished network yet) photos go to the lived
  -- experience network, which is the one /onboarding sets up.
  if auth.uid() is not null
     and not public.in_network(new.owner_id, new.network)
     and not (new.network = 'lived_experience'
              and not exists (select 1 from public.network_memberships
                               where user_id = new.owner_id and onboarding_completed_at is not null)) then
    raise exception 'You can only share media in a network you belong to'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profile_media_network_check on public.profile_media;
create trigger profile_media_network_check
  before insert or update of network on public.profile_media
  for each row execute function public.profile_media_network_check();

-- ─────────────────────────────────────────────────────────────
-- 3) Who can see media: same shape as wall posts (032)
-- ─────────────────────────────────────────────────────────────
-- Likes and comments on media follow automatically (020 checks the media
-- row is visible).
drop policy if exists "profile_media_select" on public.profile_media;
create policy "profile_media_select" on public.profile_media
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or owner_id = auth.uid()
    or (
      flagged = false
      and public.in_network(auth.uid(), profile_media.network)
      and (
        visibility = 'public'
        or (visibility = 'tribe' and public.shares_tribe(auth.uid(), profile_media.owner_id))
      )
    )
  );
