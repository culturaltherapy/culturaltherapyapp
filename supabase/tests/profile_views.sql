-- supabase/tests/profile_views.sql
--
-- Checks migration 057 ("Viewed you").
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change, so no
-- view or notification is really kept. Every line should say PASS.

do $$
declare
  a uuid;   -- a member who looks at b's profile
  b uuid;   -- the member being looked at
  m uuid;   -- a moderator
  n int;
  results text := '';
begin
  select x.id, y.id into a, b
    from public.profiles x, public.profiles y
   where x.id <> y.id
     and not coalesce(x.is_moderator, false) and not coalesce(y.is_moderator, false)
     and x.deactivated_at is null and y.deactivated_at is null
     and public.shares_network_or_discoverable(x.id, y.id)
   limit 1;
  select id into m from public.profiles where is_moderator and id not in (a, b) limit 1;
  if a is null or m is null then raise exception 'TEST NOT RUN: needs two members who share a network, and a moderator'; end if;

  -- Start clean for this pair, with the setting on for both
  delete from public.profile_views where viewed_id = b and viewer_id in (a, m);
  update public.profiles set show_profile_views = true where id in (a, b);

  -- 1) a looks at b twice
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.record_profile_view(b);
  perform public.record_profile_view(b);
  select count(*) into n from public.notifications where user_id = b and kind = 'profile_viewed' and source_user_id = a and created_at > now() - interval '1 minute';
  results := results || case when n = 1
    then E'\nPASS 1: a view sends one notification, and a second view the same day doesn''t send another'
    else E'\nFAIL 1: expected 1 notification, got ' || n end;
  select view_count into n from public.profile_views where viewer_id = a and viewed_id = b;
  results := results || case when n = 2
    then E'\nPASS 2: both views are counted'
    else E'\nFAIL 2: expected a count of 2, got ' || coalesce(n::text, 'no row') end;

  -- 2) b sees a in their list
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_profile_viewers() where viewer_id = a;
  results := results || case when n = 1
    then E'\nPASS 3: the member sees who viewed them'
    else E'\nFAIL 3: the viewer wasn''t in the list' end;

  -- 3) Looking at your own profile isn't a view
  perform public.record_profile_view(b);
  select count(*) into n from public.profile_views where viewer_id = b and viewed_id = b;
  results := results || case when n = 0
    then E'\nPASS 4: looking at your own profile isn''t recorded'
    else E'\nFAIL 4: a self-view was recorded' end;

  -- 4) Moderators aren't recorded
  perform set_config('request.jwt.claims', json_build_object('sub', m, 'role', 'authenticated')::text, true);
  perform public.record_profile_view(b);
  select count(*) into n from public.profile_views where viewer_id = m and viewed_id = b;
  results := results || case when n = 0
    then E'\nPASS 5: a moderator''s view is never recorded'
    else E'\nFAIL 5: a moderator''s view was recorded' end;

  -- 5) a turns the setting off: a's past view leaves b's list, and new views aren't recorded
  update public.profiles set show_profile_views = false where id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_profile_viewers() where viewer_id = a;
  results := results || case when n = 0
    then E'\nPASS 6: turning it off takes your views out of other people''s lists'
    else E'\nFAIL 6: a private browser still showed in the list' end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.record_profile_view(b);
  select view_count into n from public.profile_views where viewer_id = a and viewed_id = b;
  results := results || case when n = 2
    then E'\nPASS 7: with it off, your views aren''t recorded'
    else E'\nFAIL 7: a view was recorded with the setting off' end;
  update public.profiles set show_profile_views = true where id = a;

  -- 6) b turns it off: b stops seeing viewers
  update public.profiles set show_profile_views = false where id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_profile_viewers();
  results := results || case when n = 0
    then E'\nPASS 8: with it off, you don''t see who viewed you'
    else E'\nFAIL 8: the list still showed viewers with the setting off' end;
  update public.profiles set show_profile_views = true where id = b;

  -- 7) Blocking hides the viewer
  insert into public.user_blocks (blocker_id, blocked_id) values (b, a) on conflict do nothing;
  select count(*) into n from public.my_profile_viewers() where viewer_id = a;
  results := results || case when n = 0
    then E'\nPASS 9: someone you''ve blocked doesn''t appear'
    else E'\nFAIL 9: a blocked member appeared in the list' end;

  -- 8) Members can't read the table directly
  perform set_config('role', 'authenticated', true);
  begin
    select count(*) into n from public.profile_views;
    results := results || E'\nFAIL 10: the views table could be read directly';
  exception when insufficient_privilege then
    results := results || E'\nPASS 10: the views table can only be used through the app''s functions';
  end;
  perform set_config('role', 'postgres', true);

  raise exception E'Profile views test results (all changes undone):%', results;
end $$;
