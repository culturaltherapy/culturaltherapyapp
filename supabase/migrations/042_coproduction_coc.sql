-- 042_coproduction_coc.sql
--
-- Co-production code of conduct (signed off 2026-12-04 by the co-founder and
-- the safeguarding lead). Everyone must agree to it before they can start a
-- space, ask to join one, or accept an invitation. The screens show the
-- clauses; this migration makes sure nobody can skip them.
--
--   copro_coc_acceptances        who agreed, to which version, and when
--   copro_coc_version(network)   the version currently in force (null = none yet)
--   has_accepted_copro_coc()     true if the member agreed to the current version
--   accept_copro_coc()           records agreement
--   triggers on copro_members and copro_requests enforce it

-- ─────────────────────────────────────────────────────────────
-- 1) Acceptances
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_coc_acceptances (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  network         public.network_kind not null,
  version         text not null,
  clauses_visited text[] not null default '{}',
  accepted_at     timestamptz not null default now()
);

create index if not exists copro_coc_acceptances_user_idx
  on public.copro_coc_acceptances (user_id, network, version);

alter table public.copro_coc_acceptances enable row level security;

drop policy if exists "copro_coc_acceptances_select" on public.copro_coc_acceptances;
create policy "copro_coc_acceptances_select" on public.copro_coc_acceptances
  for select to authenticated using (
    user_id = auth.uid() or public.is_moderator(auth.uid())
  );
-- Written only by accept_copro_coc.

-- ─────────────────────────────────────────────────────────────
-- 2) Version in force. Change this (and lib/copro/coc.ts) when the
--    team signs off new wording: everyone is asked to agree again.
--    The carers version has no code of conduct yet (null = not required).
-- ─────────────────────────────────────────────────────────────
create or replace function public.copro_coc_version(p_network public.network_kind)
returns text
language sql
immutable
as $$
  select case p_network
    when 'lived_experience' then 'le-2026-12-04'
    else null
  end;
$$;

create or replace function public.has_accepted_copro_coc(
  p_uid uuid default auth.uid(),
  p_network public.network_kind default 'lived_experience'
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copro_coc_version(p_network) is null
      or exists (
        select 1 from public.copro_coc_acceptances a
         where a.user_id = p_uid
           and a.network = p_network
           and a.version = public.copro_coc_version(p_network)
      );
$$;

create or replace function public.accept_copro_coc(
  p_network public.network_kind,
  p_version text,
  p_clauses text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in to continue' using errcode = '42501'; end if;
  if p_version is distinct from public.copro_coc_version(p_network) then
    raise exception 'The code of conduct has changed. Please reload the page and read it again.'
      using errcode = '22023';
  end if;
  if coalesce(cardinality(p_clauses), 0) = 0 then
    raise exception 'Please read each clause first' using errcode = '22023';
  end if;
  if public.has_accepted_copro_coc(v_uid, p_network) then return; end if;

  insert into public.copro_coc_acceptances (user_id, network, version, clauses_visited)
  values (v_uid, p_network, p_version, p_clauses);

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'copro_coc_accepted', 'profile', v_uid,
          jsonb_build_object('network', p_network, 'version', p_version));
end;
$$;

grant execute on function public.copro_coc_version(public.network_kind) to authenticated;
grant execute on function public.has_accepted_copro_coc(uuid, public.network_kind) to authenticated;
grant execute on function public.accept_copro_coc(public.network_kind, text, text[]) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) Enforcement
--    - Joining a space (creating it, an accepted request, an accepted
--      invitation) needs the joiner to have agreed for every network
--      the space belongs to.
--    - Asking to join needs the asker to have agreed. Facilitators can
--      still invite anyone; the invitee agrees before accepting.
-- ─────────────────────────────────────────────────────────────
create or replace function public.copro_coc_required(p_space uuid, p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.copro_spaces s, unnest(s.networks) n
     where s.id = p_space
       and not public.has_accepted_copro_coc(p_uid, n)
  );
$$;

create or replace function public.copro_members_coc_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.copro_coc_required(new.space_id, new.user_id) then
    raise exception 'Please read and agree to the co-production code of conduct first'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists copro_members_coc_check on public.copro_members;
create trigger copro_members_coc_check
  before insert on public.copro_members
  for each row execute function public.copro_members_coc_check();

create or replace function public.copro_requests_coc_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.initiated_by = new.user_id
     and public.copro_coc_required(new.space_id, new.user_id) then
    raise exception 'Please read and agree to the co-production code of conduct first'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists copro_requests_coc_check on public.copro_requests;
create trigger copro_requests_coc_check
  before insert on public.copro_requests
  for each row execute function public.copro_requests_coc_check();
