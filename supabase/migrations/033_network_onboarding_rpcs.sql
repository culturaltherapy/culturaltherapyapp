-- 033_network_onboarding_rpcs.sql
--
-- Carers network, Phase 1 (actions). Joining, completing onboarding and
-- leaving a network happen only through these functions, so membership
-- status can't be self-granted (031 guards the table).
--
--   complete_network_onboarding(network, coc_version, clauses, presence, optins)
--   leave_network(network)

create or replace function public.complete_network_onboarding(
  p_network     public.network_kind,
  p_coc_version text,
  p_clauses     text[],
  p_presence    jsonb default '{}'::jsonb,
  p_optins      jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_birth_year smallint;
begin
  if v_uid is null then
    raise exception 'Sign in to continue' using errcode = '42501';
  end if;

  if p_coc_version is null or coalesce(cardinality(p_clauses), 0) = 0 then
    raise exception 'Please read and accept the code of conduct' using errcode = '22023';
  end if;

  if p_network = 'carers' then
    if not public.app_flag('carers_network_enabled') then
      raise exception 'The carers network isn''t open yet' using errcode = '42501';
    end if;

    -- v1 is for adults only (young carers need a separate safeguarding model)
    select birth_year into v_birth_year from public.profiles where id = v_uid;
    if v_birth_year is null
       or v_birth_year > extract(year from now())::int - 18
       or coalesce((p_presence->>'age_attested')::boolean, false) is not true then
      raise exception 'The carers network is for people aged 18 and over' using errcode = '22023';
    end if;

    insert into public.presence_carers
      (user_id, caring_status, relationship, caring_duration, carer_tags, tags_visibility, age_attested_at)
    values (
      v_uid,
      p_presence->>'caring_status',
      p_presence->>'relationship',
      nullif(p_presence->>'caring_duration', ''),
      coalesce(array(select jsonb_array_elements_text(p_presence->'carer_tags')), '{}'),
      coalesce(nullif(p_presence->>'tags_visibility', ''), 'public')::visibility,
      now()
    )
    on conflict (user_id) do update set
      caring_status   = excluded.caring_status,
      relationship    = excluded.relationship,
      caring_duration = excluded.caring_duration,
      carer_tags      = excluded.carer_tags,
      tags_visibility = excluded.tags_visibility,
      age_attested_at = excluded.age_attested_at,
      updated_at      = now();
  end if;

  insert into public.coc_acceptances (user_id, network, version, clauses_visited)
  values (v_uid, p_network, p_coc_version, p_clauses);

  insert into public.network_memberships (
    user_id, network, status, onboarding_completed_at,
    discoverable_cross_network, bridge_opt_in, reveal_membership_to_other_network
  ) values (
    v_uid, p_network, 'active', now(),
    coalesce((p_optins->>'discoverable_cross_network')::boolean, false),
    coalesce((p_optins->>'bridge_opt_in')::boolean, false),
    coalesce((p_optins->>'reveal_membership_to_other_network')::boolean, false)
  )
  on conflict (user_id, network) do update set
    status                  = 'active',
    onboarding_completed_at = coalesce(network_memberships.onboarding_completed_at, now()),
    discoverable_cross_network         = excluded.discoverable_cross_network,
    bridge_opt_in                      = excluded.bridge_opt_in,
    reveal_membership_to_other_network = excluded.reveal_membership_to_other_network;

  -- First network finished = account onboarding finished
  update public.profiles
     set onboarding_completed_at = coalesce(onboarding_completed_at, now())
   where id = v_uid;

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'network_joined', 'network_membership', v_uid,
          jsonb_build_object('network', p_network, 'coc_version', p_coc_version));
end;
$$;

revoke all on function public.complete_network_onboarding(public.network_kind, text, text[], jsonb, jsonb) from public;
grant execute on function public.complete_network_onboarding(public.network_kind, text, text[], jsonb, jsonb) to authenticated;

create or replace function public.leave_network(p_network public.network_kind)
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

  if not exists (
    select 1 from public.network_memberships
     where user_id = v_uid and status = 'active' and network <> p_network
  ) then
    raise exception 'This is your only network. To leave Cultural Therapy, deactivate your account in Settings.'
      using errcode = '22023';
  end if;

  update public.network_memberships
     set status = 'left'
   where user_id = v_uid and network = p_network and status = 'active';

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'network_left', 'network_membership', v_uid,
          jsonb_build_object('network', p_network));
end;
$$;

revoke all on function public.leave_network(public.network_kind) from public;
grant execute on function public.leave_network(public.network_kind) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- create_tribe gains a network (replaces the 005 version; callers that don't
-- pass one still get a lived-experience Tribe). The tribes_network_check
-- trigger (032) rejects networks the caller doesn't belong to.
-- ─────────────────────────────────────────────────────────────
drop function if exists public.create_tribe(text, text, text, text);

create or replace function public.create_tribe(
  p_name    text,
  p_blurb   text default null,
  p_color   text default '#2f4a32',
  p_motif   text default 'ubuntu',
  p_network public.network_kind default 'lived_experience'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tribe_id uuid;
  v_caller uuid := auth.uid();
begin
  if v_caller is null then raise exception 'Not signed in'; end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Tribe name is required';
  end if;

  insert into public.tribes (name, blurb, color, motif, owner_id, networks)
  values (trim(p_name), nullif(trim(p_blurb), ''), p_color, p_motif, v_caller, array[p_network])
  returning id into v_tribe_id;

  insert into public.tribe_members (tribe_id, user_id, role)
  values (v_tribe_id, v_caller, 'owner');

  return v_tribe_id;
end;
$$;

revoke all on function public.create_tribe(text, text, text, text, public.network_kind) from public;
grant execute on function public.create_tribe(text, text, text, text, public.network_kind) to authenticated;
