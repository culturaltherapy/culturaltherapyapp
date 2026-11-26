-- 029_presence_split.sql
--
-- Moves lived-experience data off `profiles`, which every signed-in user can
-- read (015/017). Until now `diagnosis` was readable by anyone regardless of
-- `diagnosis_visibility` — the setting was only honoured by the UI.
--
--   presence_lived_experience   experience tags. Readable by signed-in
--                               users (as before); narrowed to lived-
--                               experience network members in the carers
--                               network migrations.
--   lived_experience_diagnosis  diagnosis + its visibility, enforced here:
--                               owner, moderators, 'public', or 'tribe' /
--                               'village' when the viewer shares a Tribe.
--
-- Old app versions still write these columns to `profiles`; a trigger moves
-- any such values into the new tables and clears them on `profiles`.

-- ─────────────────────────────────────────────────────────────
-- 1) Helper: do two users share any Tribe?
-- ─────────────────────────────────────────────────────────────
create or replace function public.shares_tribe(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.tribe_members a
      join public.tribe_members b on b.tribe_id = a.tribe_id
     where a.user_id = p_a
       and b.user_id = p_b
  );
$$;

grant execute on function public.shares_tribe(uuid, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2) Tables
-- ─────────────────────────────────────────────────────────────
create table if not exists public.presence_lived_experience (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  experience_tags text[] not null default '{}',
  updated_at      timestamptz not null default now()
);

create table if not exists public.lived_experience_diagnosis (
  user_id              uuid primary key references public.profiles(id) on delete cascade,
  diagnosis            text,
  diagnosis_visibility visibility not null default 'private',
  updated_at           timestamptz not null default now()
);

alter table public.presence_lived_experience  enable row level security;
alter table public.lived_experience_diagnosis enable row level security;

-- presence_lived_experience: readable by signed-in users, owner writes
drop policy if exists "presence_le_select" on public.presence_lived_experience;
create policy "presence_le_select" on public.presence_lived_experience
  for select to authenticated using (true);

drop policy if exists "presence_le_insert" on public.presence_lived_experience;
create policy "presence_le_insert" on public.presence_lived_experience
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "presence_le_update" on public.presence_lived_experience;
create policy "presence_le_update" on public.presence_lived_experience
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "presence_le_delete" on public.presence_lived_experience;
create policy "presence_le_delete" on public.presence_lived_experience
  for delete to authenticated using (user_id = auth.uid());

-- lived_experience_diagnosis: visibility enforced server-side
drop policy if exists "le_diagnosis_select" on public.lived_experience_diagnosis;
create policy "le_diagnosis_select" on public.lived_experience_diagnosis
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_moderator(auth.uid())
    or diagnosis_visibility = 'public'
    or (diagnosis_visibility in ('tribe', 'village')
        and public.shares_tribe(auth.uid(), user_id))
  );

drop policy if exists "le_diagnosis_insert" on public.lived_experience_diagnosis;
create policy "le_diagnosis_insert" on public.lived_experience_diagnosis
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "le_diagnosis_update" on public.lived_experience_diagnosis;
create policy "le_diagnosis_update" on public.lived_experience_diagnosis
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "le_diagnosis_delete" on public.lived_experience_diagnosis;
create policy "le_diagnosis_delete" on public.lived_experience_diagnosis
  for delete to authenticated using (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────
-- 3) Backfill, then clear the copies on profiles
-- ─────────────────────────────────────────────────────────────
insert into public.presence_lived_experience (user_id, experience_tags)
select id, coalesce(experience_tags, '{}')
  from public.profiles
 where coalesce(cardinality(experience_tags), 0) > 0
on conflict (user_id) do update set experience_tags = excluded.experience_tags, updated_at = now();

insert into public.lived_experience_diagnosis (user_id, diagnosis, diagnosis_visibility)
select id, diagnosis, coalesce(diagnosis_visibility, 'private')
  from public.profiles
 where diagnosis is not null and btrim(diagnosis) <> ''
on conflict (user_id) do update
  set diagnosis = excluded.diagnosis,
      diagnosis_visibility = excluded.diagnosis_visibility,
      updated_at = now();

update public.profiles
   set experience_tags = '{}',
       diagnosis = null
 where coalesce(cardinality(experience_tags), 0) > 0
    or diagnosis is not null;

-- ─────────────────────────────────────────────────────────────
-- 4) Redirect writes from older app versions
-- ─────────────────────────────────────────────────────────────
create or replace function public.profiles_redirect_presence()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(cardinality(new.experience_tags), 0) > 0 then
    insert into public.presence_lived_experience (user_id, experience_tags)
    values (new.id, new.experience_tags)
    on conflict (user_id) do update
      set experience_tags = excluded.experience_tags, updated_at = now();
    new.experience_tags := '{}';
  end if;

  if new.diagnosis is not null and btrim(new.diagnosis) <> '' then
    insert into public.lived_experience_diagnosis (user_id, diagnosis, diagnosis_visibility)
    values (new.id, new.diagnosis, coalesce(new.diagnosis_visibility, 'private'))
    on conflict (user_id) do update
      set diagnosis = excluded.diagnosis,
          diagnosis_visibility = excluded.diagnosis_visibility,
          updated_at = now();
    new.diagnosis := null;
  elsif tg_op = 'UPDATE'
        and new.diagnosis_visibility is distinct from old.diagnosis_visibility then
    update public.lived_experience_diagnosis
       set diagnosis_visibility = coalesce(new.diagnosis_visibility, 'private'),
           updated_at = now()
     where user_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_redirect_presence on public.profiles;
create trigger profiles_redirect_presence
  before insert or update on public.profiles
  for each row execute function public.profiles_redirect_presence();

-- The old columns are dropped in a later migration, once every app version
-- in use reads from the new tables.
