-- 047_carer_supporters.sql
--
-- Carer Supporters: carers a moderator has appointed (decision 2026-12-06;
-- later the Academy carers track will lead to the same flag). For now the
-- role lets them start carers co-production spaces, like peer supporters do
-- for lived experience.
--
--   profiles.is_carer_supporter   set only by moderators, never by the app
--   set_carer_supporter()         moderators appoint / remove (audit logged)
--   mod_carer_supporters()        moderators list supporters or find carers
--   can_start_copro_space()       carers: moderators + Carer Supporters

-- ─────────────────────────────────────────────────────────────
-- 1) The flag, protected like is_peer_supporter (migration 028)
-- ─────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists is_carer_supporter boolean not null default false;

create or replace function public.profiles_guard_privileged()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.is_moderator, false)
       or coalesce(new.is_peer_supporter, false)
       or coalesce(new.is_carer_supporter, false)
       or coalesce(new.id_verified, false) then
      raise exception 'is_moderator, is_peer_supporter, is_carer_supporter and id_verified cannot be set from the app'
        using errcode = '42501';
    end if;
  elsif new.is_moderator       is distinct from old.is_moderator
     or new.is_peer_supporter  is distinct from old.is_peer_supporter
     or new.is_carer_supporter is distinct from old.is_carer_supporter
     or new.id_verified        is distinct from old.id_verified then
    raise exception 'is_moderator, is_peer_supporter, is_carer_supporter and id_verified cannot be changed from the app'
      using errcode = '42501';
  end if;

  -- Voice/video calls are a peer-supporter / moderator feature (unchanged)
  if (new.accepts_calls and (tg_op = 'INSERT' or not coalesce(old.accepts_calls, false)))
     or (new.accepts_video and (tg_op = 'INSERT' or not coalesce(old.accepts_video, false))) then
    if not (coalesce(new.is_peer_supporter, false) or coalesce(new.is_moderator, false)) then
      raise exception 'Only peer supporters and moderators can accept calls'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Moderators appoint or remove
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_carer_supporter(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_moderator(auth.uid()) then
    raise exception 'Only moderators can appoint Carer Supporters' using errcode = '42501';
  end if;
  if p_on and not public.in_network(p_user, 'carers') then
    raise exception 'Only members of the carers network can be Carer Supporters' using errcode = '22023';
  end if;

  update public.profiles set is_carer_supporter = p_on
   where id = p_user and is_carer_supporter is distinct from p_on;
  if not found then return; end if;

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (auth.uid(),
          case when p_on then 'carer_supporter_appointed' else 'carer_supporter_removed' end,
          'profile', p_user, jsonb_build_object());
end;
$$;

-- Current Carer Supporters (no search), or carers whose username matches
create or replace function public.mod_carer_supporters(p_query text default null)
returns table (id uuid, alias text, avatar_url text, is_carer_supporter boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.alias, p.avatar_url, p.is_carer_supporter
    from public.profiles p
   where public.is_moderator(auth.uid())
     and public.in_network(p.id, 'carers')
     and case
           when nullif(trim(coalesce(p_query, '')), '') is null then p.is_carer_supporter
           else p.alias ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
         end
   order by p.is_carer_supporter desc, p.alias
   limit 20;
$$;

revoke all on function public.set_carer_supporter(uuid, boolean) from public, anon;
revoke all on function public.mod_carer_supporters(text) from public, anon;
grant execute on function public.set_carer_supporter(uuid, boolean) to authenticated;
grant execute on function public.mod_carer_supporters(text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) Who can start a co-production space (038, now with Carer Supporters)
-- ─────────────────────────────────────────────────────────────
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
       or (p_network = 'carers'
           and public.copro_open(array[p_network])
           and exists (select 1 from public.profiles where id = p_uid and is_carer_supporter))
     );
$$;
