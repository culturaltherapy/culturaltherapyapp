-- 058: Read receipts ("Seen") and "typing…" in direct messages.
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/dm_read_receipts.sql
--
-- Read receipts:
--   - Two-way and on by default, like "Viewed you". A member can turn them
--     off in Edit profile: then people can't see when they've read a
--     message, and they can't see when others have read theirs.
--   - A message gets "seen_at" only when BOTH people have receipts on at the
--     moment it's read. That's the only read information the other person
--     can see.
--   - Your own read position (for unread counts) moves to dm_reads, which
--     only you can see. Before this, every message's read_at was readable
--     by both people, so turning receipts off wouldn't have hidden anything.
--
-- Also closes a gap: either person in a conversation could UPDATE any
-- message in it (including the other person's words). Messages can no
-- longer be changed directly; reading goes through mark_dm_thread_read().
--
-- Typing: sent over a PRIVATE Realtime channel per conversation,
-- "dm-typing:<thread id>", that only the two people in it can join.
-- Nothing about typing is stored.

-- 1) The setting
alter table public.profiles
  add column if not exists show_read_receipts boolean not null default true;

-- 2) What the sender can see
alter table public.dm_messages add column if not exists seen_at timestamptz;

-- 3) Each person's own read position, private to them
create table if not exists public.dm_reads (
  thread_id    uuid not null references public.dm_threads(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
alter table public.dm_reads enable row level security;
drop policy if exists "dm_reads_own" on public.dm_reads;
create policy "dm_reads_own" on public.dm_reads
  for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.dm_reads from anon, authenticated;

-- Carry over what people had already read, so nothing turns unread
insert into public.dm_reads (thread_id, user_id, last_read_at)
select m.thread_id,
       case when m.sender_id = t.user_a then t.user_b else t.user_a end,
       max(m.created_at)
  from public.dm_messages m
  join public.dm_threads t on t.id = m.thread_id
 where m.read_at is not null
 group by 1, 2
on conflict (thread_id, user_id) do nothing;

-- Messages already read were visible as read before; keep showing them as seen
update public.dm_messages set seen_at = read_at where read_at is not null and seen_at is null;

-- 4) Messages can't be edited directly any more
drop policy if exists "dm_messages_update" on public.dm_messages;

-- 5) Mark a conversation read
create or replace function public.mark_dm_thread_read(p_thread uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  other uuid;
  both_on boolean;
begin
  select case when user_a = me then user_b else user_a end into other
    from public.dm_threads where id = p_thread and (user_a = me or user_b = me);
  if other is null then return; end if;

  insert into public.dm_reads (thread_id, user_id, last_read_at)
  values (p_thread, me, now())
  on conflict (thread_id, user_id) do update set last_read_at = now();

  -- (read_at on messages is no longer written: the other person could read
  -- it. It only holds records from before this migration.)

  select coalesce((select show_read_receipts from public.profiles where id = me), true)
     and coalesce((select show_read_receipts from public.profiles where id = other), true)
    into both_on;
  if both_on then
    update public.dm_messages set seen_at = now()
     where thread_id = p_thread and sender_id = other and seen_at is null;
  end if;
end;
$$;
revoke all on function public.mark_dm_thread_read(uuid) from public, anon;
grant execute on function public.mark_dm_thread_read(uuid) to authenticated;

-- 6) Unread counts for the signed-in member's conversations
create or replace function public.my_dm_unread_counts()
returns table (thread_id uuid, unread integer)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, count(m.id)::int
    from public.dm_threads t
    join public.dm_messages m on m.thread_id = t.id and m.sender_id <> auth.uid()
    left join public.dm_reads r on r.thread_id = t.id and r.user_id = auth.uid()
   where (t.user_a = auth.uid() or t.user_b = auth.uid())
     and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
   group by t.id;
$$;
revoke all on function public.my_dm_unread_counts() from public, anon;
grant execute on function public.my_dm_unread_counts() to authenticated;

-- 7) "typing…": private channel per conversation, only its two people
create or replace function public.dm_topic_thread(p_topic text)
returns uuid
language sql
immutable
set search_path = public
as $$
  select case
    when p_topic ~ '^dm-typing:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (split_part(p_topic, ':', 2))::uuid
  end;
$$;
grant execute on function public.dm_topic_thread(text) to authenticated;

create or replace function public.is_dm_participant(p_thread uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.dm_threads
                  where id = p_thread and (user_a = auth.uid() or user_b = auth.uid()));
$$;
grant execute on function public.is_dm_participant(uuid) to authenticated;

drop policy if exists "dm_typing_receive" on realtime.messages;
create policy "dm_typing_receive" on realtime.messages
  for select to authenticated using (
    realtime.messages.extension = 'broadcast'
    and public.is_dm_participant(public.dm_topic_thread(realtime.topic()))
  );
drop policy if exists "dm_typing_send" on realtime.messages;
create policy "dm_typing_send" on realtime.messages
  for insert to authenticated with check (
    realtime.messages.extension = 'broadcast'
    and public.is_dm_participant(public.dm_topic_thread(realtime.topic()))
  );
