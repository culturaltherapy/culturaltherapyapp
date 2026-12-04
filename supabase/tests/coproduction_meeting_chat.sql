-- supabase/tests/coproduction_meeting_chat.sql
--
-- Checks migration 043 (meeting chat in our database, 12-month retention).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- Needs three lived-experience members who are not moderators, and one moderator.

do $$
declare
  f uuid;   -- facilitator
  c uuid;   -- contributor
  x uuid;   -- not in the space
  md uuid;  -- moderator (not in the space)
  sp uuid;
  mt uuid;
  n int;
  flag boolean;
  res jsonb;
  results text := '';
begin
  select p.id into f from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active'
   order by p.created_at limit 1;
  select p.id into c from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id <> f
   order by p.created_at limit 1;
  select p.id into x from public.profiles p
    join public.network_memberships m on m.user_id = p.id
   where not p.is_moderator and m.network = 'lived_experience' and m.status = 'active' and p.id not in (f, c)
   order by p.created_at limit 1;
  select id into md from public.profiles where is_moderator order by created_at limit 1;
  if f is null or c is null or x is null or md is null then
    raise exception 'TEST NOT RUN: needs three lived-experience members who are not moderators, and a moderator';
  end if;

  -- Setup as admin: a space with f (facilitator) and c (contributor), and a meeting
  update public.app_config set value = 'true' where key = 'coproduction_enabled';
  insert into public.copro_coc_acceptances (user_id, network, version, clauses_visited)
  select u, 'lived_experience', public.copro_coc_version('lived_experience'), array['copro_coc1']
    from unnest(array[f, c]) u;
  insert into public.copro_spaces (title, purpose, networks, visibility, join_mode, created_by)
  values ('__test chat space', 'testing', '{lived_experience}', 'listed', 'request', f)
  returning id into sp;
  insert into public.copro_members (space_id, user_id, role) values (sp, f, 'facilitator'), (sp, c, 'contributor');
  insert into public.copro_meetings (space_id, title, scheduled_for, created_by, status)
  values (sp, '__test chat meeting', now(), f, 'live')
  returning id into mt;

  perform set_config('role', 'authenticated', true);

  -- ── Members chat ────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.copro_meeting_messages (meeting_id, author_id, body) values (mt, c, '  hello everyone  ');
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_meeting_messages where meeting_id = mt and body = 'hello everyone';
  results := results || case when n = 1
    then E'\nPASS 1: members can chat and read each other''s messages'
    else E'\nFAIL 1: a member''s message wasn''t readable by another member' end;

  begin
    insert into public.copro_meeting_messages (meeting_id, author_id, body) values (mt, c, 'pretending to be c');
    results := results || E'\nFAIL 2: someone posted a message as another person';
  exception when others then
    results := results || E'\nPASS 2: you can only post as yourself';
  end;

  -- ── Outsiders ───────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_meeting_messages where meeting_id = mt;
  results := results || case when n = 0
    then E'\nPASS 3: people outside the space can''t read the chat'
    else E'\nFAIL 3: an outsider can read the chat' end;
  begin
    insert into public.copro_meeting_messages (meeting_id, author_id, body) values (mt, x, 'let me in');
    results := results || E'\nFAIL 4: an outsider posted in the chat';
  exception when others then
    results := results || E'\nPASS 4: people outside the space can''t post';
  end;

  -- ── Moderators ──────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', md, 'role', 'authenticated')::text, true);
  insert into public.copro_meeting_messages (meeting_id, author_id, body) values (mt, md, 'moderator here');
  select as_moderator into flag from public.copro_meeting_messages where meeting_id = mt and author_id = md;
  results := results || case when flag
    then E'\nPASS 5: a moderator outside the space can post, shown as "Moderator"'
    else E'\nFAIL 5: a moderator''s message isn''t marked as from a moderator' end;

  perform public.mod_hide_content('copro_meeting_messages',
    (select id from public.copro_meeting_messages where meeting_id = mt and author_id = c), true);
  perform set_config('request.jwt.claims', json_build_object('sub', f, 'role', 'authenticated')::text, true);
  select count(*) into n from public.copro_meeting_messages where meeting_id = mt and author_id = c;
  results := results || case when n = 0
    then E'\nPASS 6: moderators can hide a chat message'
    else E'\nFAIL 6: a hidden message is still visible' end;

  -- ── After the meeting ───────────────────────────────────────
  perform set_config('role', 'postgres', true);
  update public.copro_meetings set status = 'ended', ended_at = now() where id = mt;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    insert into public.copro_meeting_messages (meeting_id, author_id, body) values (mt, c, 'too late');
    results := results || E'\nFAIL 7: someone posted after the meeting ended';
  exception when others then
    results := results || E'\nPASS 7: the chat closes when the meeting ends';
  end;

  -- ── 12-month retention ──────────────────────────────────────
  begin
    perform public.purge_old_copro_meeting_data();
    results := results || E'\nFAIL 8: a member could run the clean-up';
  exception when insufficient_privilege then
    results := results || E'\nPASS 8: members can''t run the clean-up';
  end;

  perform set_config('role', 'postgres', true);
  update public.copro_meeting_messages set created_at = now() - interval '13 months'
   where meeting_id = mt and author_id = md;
  insert into public.copro_meeting_attendance (meeting_id, user_id, joined_at, left_at)
  values (mt, c, now() - interval '13 months', now() - interval '13 months'),
         (mt, f, now() - interval '1 month',  now() - interval '1 month');
  res := public.purge_old_copro_meeting_data();
  select count(*) into n from public.copro_meeting_messages where meeting_id = mt;
  results := results || case when n = 1 and (res->>'messages')::int >= 1
    then E'\nPASS 9: chat messages older than 12 months are deleted, newer ones kept'
    else E'\nFAIL 9: chat clean-up didn''t work (' || res::text || ')' end;
  select count(*) into n from public.copro_meeting_attendance where meeting_id = mt;
  results := results || case when n = 1
    then E'\nPASS 10: attendance older than 12 months is deleted, newer kept'
    else E'\nFAIL 10: attendance clean-up didn''t work' end;

  select count(*) into n from cron.job where jobname = 'purge-old-copro-meeting-data';
  results := results || case when n = 1
    then E'\nPASS 11: the nightly clean-up is scheduled'
    else E'\nFAIL 11: the nightly clean-up isn''t scheduled' end;

  raise exception 'TEST RESULTS (all test changes have been undone):%', results;
end $$;
