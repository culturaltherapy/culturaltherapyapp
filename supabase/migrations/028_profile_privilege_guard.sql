-- 028_profile_privilege_guard.sql
--
-- Stops signed-in users granting themselves privileged profile flags.
--
-- `profiles_update_own` (015) lets a user update every column of their own
-- row, which included is_moderator, is_peer_supporter and id_verified. This
-- trigger rejects changes to those columns when the request comes from the
-- app (roles `authenticated` / `anon`). Security-definer functions, the
-- service role and the SQL editor run as other roles and are unaffected, so
-- moderators can still be appointed from the dashboard or by server code.
--
-- Prerequisite for the carers network: new role/status columns must never be
-- self-grantable.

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
       or coalesce(new.id_verified, false) then
      raise exception 'is_moderator, is_peer_supporter and id_verified cannot be set from the app'
        using errcode = '42501';
    end if;
  elsif new.is_moderator      is distinct from old.is_moderator
     or new.is_peer_supporter is distinct from old.is_peer_supporter
     or new.id_verified       is distinct from old.id_verified then
    raise exception 'is_moderator, is_peer_supporter and id_verified cannot be changed from the app'
      using errcode = '42501';
  end if;

  -- Voice/video calls are a peer-supporter / moderator feature. The edit
  -- screen already hides the toggles; this enforces it server-side. Only a
  -- change to true is checked, so existing rows keep saving normally.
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

drop trigger if exists profiles_guard_privileged on public.profiles;
create trigger profiles_guard_privileged
  before insert or update on public.profiles
  for each row execute function public.profiles_guard_privileged();

-- Onboarding used to write id_verified = true from the client. Until a real
-- ID vendor (Persona / Onfido) is wired in, onboarding calls this instead.
-- TEMPORARY: replace with the vendor's server-side webhook, then drop it.
create or replace function public.mark_id_verified_simulated()
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles set id_verified = true where id = auth.uid();
$$;

revoke all on function public.mark_id_verified_simulated() from public;
grant execute on function public.mark_id_verified_simulated() to authenticated;
