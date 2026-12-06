-- 046_welcome_after_email_confirmed.sql
--
-- New accounts must now confirm their email address (Supabase → Authentication
-- → Email → "Confirm email" turned on, 2026-12-06). The welcome email used to
-- be queued the moment an account was created, so a new member got "Confirm
-- your email" and "Welcome, finish your profile" together, and the welcome
-- button led to a sign-in that failed until they had confirmed.
--
-- Now the welcome email is queued when the email is confirmed:
--   - at creation, if it's already confirmed (Google sign-in, or confirmation off)
--   - otherwise, the moment email_confirmed_at is first set.
-- The profile row is still created at once (same as migration 026).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  if new.email is not null and new.email_confirmed_at is not null then
    insert into public.account_email_queue (user_id, to_email, template)
    values (new.id, new.email, 'welcome_signup');
  end if;

  return new;
end;
$$;

create or replace function public.handle_user_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null
     and new.email is not null
     and not exists (select 1 from public.account_email_queue q
                      where q.user_id = new.id and q.template = 'welcome_signup') then
    insert into public.account_email_queue (user_id, to_email, template)
    values (new.id, new.email, 'welcome_signup');
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_user_email_confirmed();
