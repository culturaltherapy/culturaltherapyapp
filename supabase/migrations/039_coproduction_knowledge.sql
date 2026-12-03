-- 039_coproduction_knowledge.sql
-- Co-production spaces, phase 2: cross-referencing (links), corroboration,
-- and a consent-based decision log.
--
-- Items that can be linked or corroborated are identified by (type, id):
--   thread, reply, document, decision   (note and meeting arrive in later phases)
-- Every row stores its space_id, and a trigger checks that the items really
-- belong to that space, so RLS only has to check space membership.
--
-- Contributors and facilitators can add links, corroborations, decisions and
-- responses; observers read only. Hiding plugs into mod_hide_content.

-- ─────────────────────────────────────────────────────────────
-- 2) Decisions (created first so copro_item_space can see them)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_decisions (
  id           uuid primary key default gen_random_uuid(),
  space_id     uuid not null references public.copro_spaces(id) on delete cascade,
  title        text not null check (char_length(trim(title)) between 3 and 140),
  proposal     text not null check (char_length(trim(proposal)) between 1 and 5000),
  status       text not null default 'open' check (status in ('open', 'agreed', 'not_agreed', 'withdrawn')),
  closes_at    timestamptz,
  outcome_note text check (outcome_note is null or char_length(outcome_note) <= 2000),
  created_by   uuid not null references public.profiles(id) on delete cascade,
  decided_by   uuid references public.profiles(id) on delete set null,
  decided_at   timestamptz,
  is_hidden    boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists copro_decisions_space_idx on public.copro_decisions (space_id, created_at desc);

create table if not exists public.copro_decision_responses (
  id          uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.copro_decisions(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  response    text not null check (response in ('agree', 'stand_aside', 'object')),
  reason      text check (reason is null or char_length(reason) <= 2000),
  is_hidden   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (decision_id, user_id),
  -- An objection needs a reason, so the group can respond to it
  check (response <> 'object' or char_length(trim(coalesce(reason, ''))) > 0)
);

alter table public.copro_decisions          enable row level security;
alter table public.copro_decision_responses enable row level security;

drop policy if exists "copro_decisions_select" on public.copro_decisions;
create policy "copro_decisions_select" on public.copro_decisions
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (public.is_copro_member(space_id)
        and (not is_hidden or created_by = auth.uid())
        and not public.is_blocked(auth.uid(), created_by))
  );
drop policy if exists "copro_decisions_insert" on public.copro_decisions;
create policy "copro_decisions_insert" on public.copro_decisions
  for insert to authenticated
  with check (created_by = auth.uid() and status = 'open' and not is_hidden
              and decided_by is null and decided_at is null
              and public.copro_can_write(space_id));
-- Closing a decision (recording the outcome) goes through close_copro_decision.
-- The proposer can still edit the wording while it's open and nobody has responded.
drop policy if exists "copro_decisions_update" on public.copro_decisions;
create policy "copro_decisions_update" on public.copro_decisions
  for update to authenticated
  using (created_by = auth.uid() and status = 'open'
         and not exists (select 1 from public.copro_decision_responses r where r.decision_id = copro_decisions.id))
  with check (created_by = auth.uid() and status = 'open');
drop policy if exists "copro_decisions_delete" on public.copro_decisions;
create policy "copro_decisions_delete" on public.copro_decisions
  for delete to authenticated
  using (public.copro_is_facilitator(space_id)
         or (created_by = auth.uid()
             and not exists (select 1 from public.copro_decision_responses r where r.decision_id = copro_decisions.id)));

create or replace function public.copro_decisions_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_moderator(auth.uid())
     and (new.is_hidden is distinct from old.is_hidden
          or new.space_id is distinct from old.space_id
          or new.created_by is distinct from old.created_by
          or new.status is distinct from old.status
          or new.decided_by is distinct from old.decided_by
          or new.decided_at is distinct from old.decided_at
          or new.outcome_note is distinct from old.outcome_note) then
    raise exception 'Use "Record the outcome" to close a decision' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists copro_decisions_guard on public.copro_decisions;
create trigger copro_decisions_guard
  before update on public.copro_decisions
  for each row execute function public.copro_decisions_guard();

-- Responses: members can read everyone's; contributors and facilitators respond
drop policy if exists "copro_decision_responses_select" on public.copro_decision_responses;
create policy "copro_decision_responses_select" on public.copro_decision_responses
  for select to authenticated using (
    public.is_moderator(auth.uid())
    or (exists (select 1 from public.copro_decisions d where d.id = decision_id)
        and (not is_hidden or user_id = auth.uid())
        and not public.is_blocked(auth.uid(), user_id))
  );
-- Writes go through respond_copro_decision (one response per person, open decisions only).

create or replace function public.respond_copro_decision(p_decision uuid, p_response text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  d public.copro_decisions%rowtype;
begin
  select * into d from public.copro_decisions where id = p_decision;
  if d.id is null or d.is_hidden then raise exception 'Decision not found'; end if;
  if not public.copro_can_write(d.space_id, v_uid) then
    raise exception 'Only contributors and facilitators can respond' using errcode = '42501';
  end if;
  if d.status <> 'open' or (d.closes_at is not null and d.closes_at < now()) then
    raise exception 'This decision is closed' using errcode = '22023';
  end if;

  insert into public.copro_decision_responses (decision_id, user_id, response, reason)
  values (p_decision, v_uid, p_response, nullif(trim(p_reason), ''))
  on conflict (decision_id, user_id) do update set
    response = excluded.response, reason = excluded.reason, updated_at = now();
end;
$$;

create or replace function public.withdraw_copro_response(p_decision uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.copro_decision_responses r
   using public.copro_decisions d
   where r.decision_id = p_decision and r.user_id = auth.uid()
     and d.id = r.decision_id and d.status = 'open';
end;
$$;

-- Facilitators record the outcome. The proposer may withdraw their own.
create or replace function public.close_copro_decision(p_decision uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  d public.copro_decisions%rowtype;
begin
  select * into d from public.copro_decisions where id = p_decision;
  if d.id is null then raise exception 'Decision not found'; end if;
  if d.status <> 'open' then raise exception 'This decision is already closed' using errcode = '22023'; end if;
  if p_status not in ('agreed', 'not_agreed', 'withdrawn') then
    raise exception 'Unknown outcome' using errcode = '22023';
  end if;
  if not (public.copro_is_facilitator(d.space_id, v_uid)
          or (p_status = 'withdrawn' and d.created_by = v_uid)) then
    raise exception 'Only facilitators can record the outcome' using errcode = '42501';
  end if;

  update public.copro_decisions
     set status = p_status, outcome_note = nullif(trim(p_note), ''),
         decided_by = v_uid, decided_at = now()
   where id = p_decision;

  insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
  values (v_uid, 'copro_decision_' || p_status, 'copro_decision', p_decision,
          jsonb_build_object('space_id', d.space_id));
end;
$$;

grant execute on function public.respond_copro_decision(uuid, text, text) to authenticated;
grant execute on function public.withdraw_copro_response(uuid)            to authenticated;
grant execute on function public.close_copro_decision(uuid, text, text)   to authenticated;

-- Tell contributors and facilitators when a new decision needs their response
create or replace function public.copro_decision_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_title text;
begin
  select title into v_title from public.copro_spaces where id = new.space_id;
  insert into public.notifications (user_id, kind, source_user_id, ref_kind, ref_id, payload)
  select m.user_id, 'copro_decision_open', new.created_by, 'copro_space', new.space_id,
         jsonb_build_object('space_title', v_title, 'decision_id', new.id, 'decision_title', new.title)
    from public.copro_members m
   where m.space_id = new.space_id and m.user_id <> new.created_by
     and m.role in ('facilitator', 'contributor');
  return new;
end;
$$;
drop trigger if exists copro_decision_notify on public.copro_decisions;
create trigger copro_decision_notify
  after insert on public.copro_decisions
  for each row execute function public.copro_decision_notify();

-- ─────────────────────────────────────────────────────────────
-- 1) Which space does an item belong to?
-- ─────────────────────────────────────────────────────────────
create or replace function public.copro_item_space(p_type text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case p_type
    when 'thread'   then (select space_id from public.copro_threads   where id = p_id)
    when 'reply'    then (select t.space_id from public.copro_replies r
                            join public.copro_threads t on t.id = r.thread_id where r.id = p_id)
    when 'document' then (select space_id from public.copro_documents where id = p_id)
    when 'decision' then (select space_id from public.copro_decisions where id = p_id)
  end;
$$;
grant execute on function public.copro_item_space(text, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) Links (cross-referencing)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_links (
  id           uuid primary key default gen_random_uuid(),
  space_id     uuid not null references public.copro_spaces(id) on delete cascade,
  from_type    text not null check (from_type in ('thread', 'reply', 'document', 'decision')),
  from_id      uuid not null,
  to_type      text not null check (to_type in ('thread', 'reply', 'document', 'decision')),
  to_id        uuid not null,
  anchor_page  int  check (anchor_page is null or anchor_page between 1 and 10000),
  anchor_quote text check (anchor_quote is null or char_length(anchor_quote) <= 500),
  note         text check (note is null or char_length(note) <= 500),
  created_by   uuid not null references public.profiles(id) on delete cascade,
  is_hidden    boolean not null default false,
  created_at   timestamptz not null default now(),
  check (not (from_type = to_type and from_id = to_id))
);
create index if not exists copro_links_from_idx on public.copro_links (from_type, from_id);
create index if not exists copro_links_to_idx   on public.copro_links (to_type, to_id);

-- ─────────────────────────────────────────────────────────────
-- 4) Corroborations
-- ─────────────────────────────────────────────────────────────
create table if not exists public.copro_corroborations (
  id                 uuid primary key default gen_random_uuid(),
  space_id           uuid not null references public.copro_spaces(id) on delete cascade,
  item_type          text not null check (item_type in ('thread', 'reply', 'document', 'decision')),
  item_id            uuid not null,
  kind               text not null check (kind in ('lived_this_too', 'matches_my_practice', 'has_source', 'questions_this')),
  note               text check (note is null or char_length(note) <= 1000),
  source_document_id uuid references public.copro_documents(id) on delete set null,
  anchor_page        int  check (anchor_page is null or anchor_page between 1 and 10000),
  anchor_quote       text check (anchor_quote is null or char_length(anchor_quote) <= 500),
  created_by         uuid not null references public.profiles(id) on delete cascade,
  is_hidden          boolean not null default false,
  created_at         timestamptz not null default now(),
  unique (item_type, item_id, created_by, kind),
  -- "Questions this" needs a note saying why
  check (kind <> 'questions_this' or char_length(trim(coalesce(note, ''))) > 0)
);
create index if not exists copro_corroborations_item_idx on public.copro_corroborations (item_type, item_id);

alter table public.copro_links          enable row level security;
alter table public.copro_corroborations enable row level security;

-- Items must belong to the row's space (and a source document to it too)
create or replace function public.copro_knowledge_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'copro_links' then
    if public.copro_item_space(new.from_type, new.from_id) is distinct from new.space_id
       or public.copro_item_space(new.to_type, new.to_id) is distinct from new.space_id then
      raise exception 'Links must be between items in the same space' using errcode = '42501';
    end if;
  else
    if public.copro_item_space(new.item_type, new.item_id) is distinct from new.space_id then
      raise exception 'That item isn''t in this space' using errcode = '42501';
    end if;
    if new.source_document_id is not null
       and public.copro_item_space('document', new.source_document_id) is distinct from new.space_id then
      raise exception 'The source must be a document in this space' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists copro_links_check on public.copro_links;
create trigger copro_links_check
  before insert or update on public.copro_links
  for each row execute function public.copro_knowledge_check();
drop trigger if exists copro_corroborations_check on public.copro_corroborations;
create trigger copro_corroborations_check
  before insert or update on public.copro_corroborations
  for each row execute function public.copro_knowledge_check();

do $$
declare t text;
begin
  foreach t in array array['copro_links', 'copro_corroborations'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format($p$
      create policy %I on public.%I for select to authenticated using (
        public.is_moderator(auth.uid())
        or (public.is_copro_member(space_id)
            and (not is_hidden or created_by = auth.uid())
            and not public.is_blocked(auth.uid(), created_by))
      )$p$, t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format($p$
      create policy %I on public.%I for insert to authenticated
      with check (created_by = auth.uid() and not is_hidden and public.copro_can_write(space_id))
      $p$, t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format($p$
      create policy %I on public.%I for delete to authenticated
      using (created_by = auth.uid() or public.copro_is_facilitator(space_id))
      $p$, t || '_delete', t);
  end loop;
end $$;

-- Deleting an item removes the links and corroborations that point at it
create or replace function public.copro_item_cleanup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_type text := tg_argv[0];
begin
  delete from public.copro_links
   where (from_type = v_type and from_id = old.id) or (to_type = v_type and to_id = old.id);
  delete from public.copro_corroborations where item_type = v_type and item_id = old.id;
  return old;
end;
$$;
drop trigger if exists copro_threads_cleanup   on public.copro_threads;
create trigger copro_threads_cleanup   after delete on public.copro_threads   for each row execute function public.copro_item_cleanup('thread');
drop trigger if exists copro_replies_cleanup   on public.copro_replies;
create trigger copro_replies_cleanup   after delete on public.copro_replies   for each row execute function public.copro_item_cleanup('reply');
drop trigger if exists copro_documents_cleanup on public.copro_documents;
create trigger copro_documents_cleanup after delete on public.copro_documents for each row execute function public.copro_item_cleanup('document');
drop trigger if exists copro_decisions_cleanup on public.copro_decisions;
create trigger copro_decisions_cleanup after delete on public.copro_decisions for each row execute function public.copro_item_cleanup('decision');

-- Authors can't un-hide their own hidden rows (guard from 038)
drop trigger if exists copro_links_hidden_guard on public.copro_links;
create trigger copro_links_hidden_guard before update on public.copro_links
  for each row execute function public.copro_hidden_guard();
drop trigger if exists copro_corroborations_hidden_guard on public.copro_corroborations;
create trigger copro_corroborations_hidden_guard before update on public.copro_corroborations
  for each row execute function public.copro_hidden_guard();
drop trigger if exists copro_decision_responses_hidden_guard on public.copro_decision_responses;
create trigger copro_decision_responses_hidden_guard before update on public.copro_decision_responses
  for each row execute function public.copro_hidden_guard();

-- ─────────────────────────────────────────────────────────────
-- 5) Notifications: add copro_decision_open (same list as 038)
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
    'copro_accepted',
    'copro_decision_open'
  ));

-- ─────────────────────────────────────────────────────────────
-- 6) Moderation: hiding (same as 038, plus phase 2 tables)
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
    'copro_documents',
    'copro_decisions',
    'copro_decision_responses',
    'copro_corroborations',
    'copro_links'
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
