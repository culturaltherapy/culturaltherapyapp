-- 035_blocks_and_network_settings.sql
-- Blocking members ("Hide me from someone") and the Settings screen for
-- networks.
--
-- 031 added user_blocks and is_blocked(), and profiles, presence and new
-- connection requests already respect blocks. This migration:
--   1) stops blocked pairs messaging each other (are_connected now says no),
--   2) adds block_user / unblock_user, which also withdraw any pending
--      connection request between the two people,
--   3) adds my_blocks(), so Settings can list who you've blocked (their
--      profile is hidden from you, so a plain select can't show their name).
--
-- Leaving a network (leave_network) and editing opt-ins (own-row update on
-- network_memberships) already exist in 031/033.

-- ─────────────────────────────────────────────────────────────
-- 1) No messages between blocked members
-- ─────────────────────────────────────────────────────────────
create or replace function public.are_connected(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select not public.is_blocked(p_user_a, p_user_b)
     and exists (
       select 1 from public.connections
        where status = 'accepted'
          and least(requester_id, recipient_id)    = least(p_user_a, p_user_b)
          and greatest(requester_id, recipient_id) = greatest(p_user_a, p_user_b)
     );
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Block / unblock
-- ─────────────────────────────────────────────────────────────
create or replace function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in to continue' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_uid then
    raise exception 'You can''t block yourself' using errcode = '22023';
  end if;

  insert into public.user_blocks (blocker_id, blocked_id)
  values (v_uid, p_user)
  on conflict do nothing;

  -- Withdraw any pending request either way. Accepted connections are kept
  -- (so unblocking restores them) but are_connected() ignores them now.
  update public.connections
     set status = 'cancelled', responded_at = now()
   where status = 'pending'
     and pair_a = least(v_uid, p_user)
     and pair_b = greatest(v_uid, p_user);

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'user_blocked', 'profile', p_user, '{}'::jsonb);
end;
$$;

create or replace function public.unblock_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in to continue' using errcode = '42501';
  end if;

  delete from public.user_blocks where blocker_id = v_uid and blocked_id = p_user;

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'user_unblocked', 'profile', p_user, '{}'::jsonb);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3) Who have I blocked?
-- ─────────────────────────────────────────────────────────────
create or replace function public.my_blocks()
returns table (
  blocked_id   uuid,
  alias        text,
  avatar_url   text,
  avatar_color text,
  blocked_at   timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select b.blocked_id, p.alias, p.avatar_url, p.avatar_color, b.created_at
    from public.user_blocks b
    left join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;

revoke all on function public.block_user(uuid)   from public;
revoke all on function public.unblock_user(uuid) from public;
revoke all on function public.my_blocks()        from public;
grant execute on function public.block_user(uuid)   to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;
grant execute on function public.my_blocks()        to authenticated;
