-- supabase/tests/safeguarding_retention.sql
--
-- Checks migration 052 (reports and the moderation record are kept for
-- 2 years after an account is deleted, then deleted).
--
-- HOW TO READ THE RESULT
-- Paste the whole file into the Supabase SQL Editor and click Run.
-- It always finishes with a red "error" box listing the results. That is
-- deliberate: raising an error at the end undoes every test change. Every
-- line should say PASS.
--
-- It never deletes a real account: it uses made-up "deleted" accounts
-- (random ids) and test reports about one real member.

do $$
declare
  x uuid;                                -- a real member (still here)
  g1 uuid := gen_random_uuid();          -- deleted 3 years ago
  g2 uuid := gen_random_uuid();          -- deleted 1 year ago
  r0 uuid; r1 uuid; r2 uuid; r3 uuid; r4 uuid;
  n int;
  rb uuid; su uuid;
  results text := '';
begin
  select id into x from public.profiles where not is_moderator order by created_at limit 1;
  if x is null then raise exception 'TEST NOT RUN: needs a member'; end if;

  -- 1) The link to the reporter no longer deletes reports
  select count(*) into n from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
   where con.conrelid = 'public.mod_reports'::regclass and con.contype = 'f'
     and att.attname = 'reporter_id' and con.confdeltype = 'n';
  results := results || case when n = 1
    then E'\nPASS 1: deleting a reporter keeps their reports'
    else E'\nFAIL 1: reports are still deleted with the reporter' end;

  select count(*) into n from pg_trigger
   where tgrelid = 'public.profiles'::regclass and tgname = 'profiles_record_deleted';
  results := results || case when n = 1
    then E'\nPASS 2: account deletions are dated'
    else E'\nFAIL 2: no trigger recording deleted accounts' end;

  -- 2) New reports work out who they're about
  insert into public.mod_reports (reporter_id, target_kind, target_table, target_id, reason)
  values (x, 'profile', 'profiles', x, (enum_range(null::report_reason))[1])
  returning id, reported_by, subject_user_id into r0, rb, su;
  results := results || case when rb = x and su = x
    then E'\nPASS 3: a new report records who made it and who it is about'
    else E'\nFAIL 3: reported_by/subject_user_id not filled in' end;

  -- 3) Made-up deleted accounts and reports
  insert into public.deleted_accounts (user_id, deleted_at)
  values (g1, now() - interval '3 years'), (g2, now() - interval '1 year');

  insert into public.mod_reports (reporter_id, reported_by, subject_user_id, target_kind, target_id, reason)
  values (null, x,  g1, 'profile', g1, (enum_range(null::report_reason))[1]) returning id into r1;
  insert into public.mod_reports (reporter_id, reported_by, subject_user_id, target_kind, target_id, reason)
  values (null, x,  g2, 'profile', g2, (enum_range(null::report_reason))[1]) returning id into r2;
  insert into public.mod_reports (reporter_id, reported_by, subject_user_id, target_kind, target_table, target_id, reason)
  values (null, g1, null, 'message', 'direct_messages', gen_random_uuid(), (enum_range(null::report_reason))[1]) returning id into r3;
  insert into public.mod_reports (reporter_id, reported_by, subject_user_id, target_kind, target_id, reason)
  values (null, g1, x,  'profile', x,  (enum_range(null::report_reason))[1]) returning id into r4;
  -- (the fill-in trigger keeps values that are already given)
  update public.mod_reports set subject_user_id = null where id = r3;

  insert into public.audit_log (action, target_kind, target_id) values
    ('report_status_actioned', 'mod_report', r1),
    ('report_status_actioned', 'mod_report', r2),
    ('__test', 'profile', g1),
    ('__test', 'profile', g2);

  perform public.purge_expired_safeguarding_records();

  select count(*) into n from public.mod_reports where id = r1;
  results := results || case when n = 0
    then E'\nPASS 4: reports about someone deleted over 2 years ago are deleted'
    else E'\nFAIL 4: an expired report was kept' end;

  select count(*) into n from public.mod_reports where id = r2;
  results := results || case when n = 1
    then E'\nPASS 5: reports about someone deleted under 2 years ago are kept'
    else E'\nFAIL 5: a report was deleted too early' end;

  select count(*) into n from public.mod_reports where id = r3;
  results := results || case when n = 0
    then E'\nPASS 6: reports with no single subject go 2 years after their reporter'
    else E'\nFAIL 6: an expired report with no subject was kept' end;

  select count(*) into n from public.mod_reports where id = r4 and reported_by is null;
  results := results || case when n = 1
    then E'\nPASS 7: reports about someone still here stay, without the deleted reporter'
    else E'\nFAIL 7: report about a current member was deleted or still names the reporter' end;

  select count(*) into n from public.audit_log
   where (target_kind = 'mod_report' and target_id = r1) or (target_kind = 'profile' and target_id = g1);
  results := results || case when n = 0
    then E'\nPASS 8: the moderation record for expired reports and people is deleted'
    else E'\nFAIL 8: ' || n || ' expired moderation records remain' end;

  select count(*) into n from public.audit_log
   where (target_kind = 'mod_report' and target_id = r2) or (target_kind = 'profile' and target_id = g2);
  results := results || case when n = 2
    then E'\nPASS 9: the moderation record within 2 years is kept'
    else E'\nFAIL 9: moderation records were deleted too early' end;

  raise exception E'Safeguarding retention test results (all changes undone):%', results;
end $$;
