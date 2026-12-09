-- 049: Deleting room suggestions (follows 048).
--
-- Run in the Supabase SQL Editor. Safe to run twice.
-- Test: supabase/tests/room_suggestion_delete.sql
--
--   delete_room_suggestion(id)
--     members:    withdraw their own suggestion while it is still waiting
--     moderators: delete any suggestion (tests, spam, old ones); audit logged
--   Notifications about the suggestion are removed with it. A room that was
--   already created from an approved suggestion stays.

create or replace function public.delete_room_suggestion(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.discussion_room_suggestions;
  v_mod boolean := public.is_moderator(auth.uid());
begin
  if auth.uid() is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;

  select * into s from public.discussion_room_suggestions where id = p_id for update;
  if not found then
    raise exception 'Suggestion not found' using errcode = 'P0002';
  end if;

  if not v_mod then
    if s.suggested_by <> auth.uid() then
      raise exception 'You can only withdraw your own suggestions' using errcode = '42501';
    end if;
    if s.status <> 'pending' then
      raise exception 'Only suggestions still waiting for review can be withdrawn' using errcode = '22023';
    end if;
  end if;

  delete from public.notifications
   where ref_kind = 'room_suggestion' and ref_id = p_id;
  delete from public.discussion_room_suggestions where id = p_id;

  if v_mod then
    insert into public.audit_log (actor_id, action, target_kind, target_id, meta)
    values (auth.uid(), 'room_suggestion_deleted', 'room_suggestion', p_id,
            jsonb_build_object('title', s.title, 'network', s.network, 'status', s.status,
                               'suggested_by', s.suggested_by, 'room_id', s.room_id));
  end if;
end;
$$;

grant execute on function public.delete_room_suggestion(uuid) to authenticated;
