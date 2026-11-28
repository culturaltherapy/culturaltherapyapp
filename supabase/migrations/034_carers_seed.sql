-- 034_carers_seed.sql
--
-- Carers network, Phase 1 (content). Requires 031–032.
--
-- 1) Carers discussion rooms (Bantu/Ubuntu motif throughout carers spaces —
--    one motif tradition per surface).
-- 2) crisis_resources gains a category, so carer support lines can sit
--    beside (not inside) the general crisis lines.
--
-- Apply together with the app release that filters crisis resources by
-- category; the current app would otherwise list carer support lines among
-- the crisis lines.

-- ─────────────────────────────────────────────────────────────
-- 1) Carers discussion rooms
-- ─────────────────────────────────────────────────────────────
insert into public.discussion_rooms (title, blurb, motif, is_chat, networks)
select v.title, v.blurb, 'ubuntu', v.is_chat, '{carers}'::public.network_kind[]
  from (values
    ('New to caring',                   'Finding your feet when someone you love is unwell.',  false),
    ('Navigating services & hospital',  'Appointments, wards, sectioning and being heard.',    false),
    ('Looking after yourself',          'Rest, boundaries and asking for help.',               false),
    ('Faith, family & stigma',          'When church, culture or family make it harder.',      false),
    ('Former & bereaved carers',        'Life after caring, and grief in all its forms.',      false),
    ('Right now · carers',              'Live chatroom for carers — moderated, peer-only.',    true)
  ) as v(title, blurb, is_chat)
 where not exists (
   select 1 from public.discussion_rooms r
    where r.title = v.title and r.networks = '{carers}'::public.network_kind[]
 );

-- ─────────────────────────────────────────────────────────────
-- 2) Crisis resources by category
-- ─────────────────────────────────────────────────────────────
--   crisis           general crisis lines (every existing row)
--   carer_support    support for carers themselves
--   cared_for_crisis what to do when the person you care for is in crisis
alter table public.crisis_resources
  add column if not exists category text not null default 'crisis'
    check (category in ('crisis', 'carer_support', 'cared_for_crisis'));

-- Each number below was checked on the organisation's own website on
-- 2026-11-28. Re-check before adding more; don't copy numbers from elsewhere.
--   Carers UK:        carersuk.org/help-and-advice/helpline-and-other-support/
--   Rethink:          rethink.org/advice-and-information/about-our-advice-service/contacting-the-advice-service/
--                     (advises carers; England only; not a crisis service)
--   Caregiver Action Network: caregiveraction.org/helpdesk/
insert into public.crisis_resources (country_code, name, phone, url, hours, category)
select v.country_code, v.name, v.phone, v.url, v.hours, 'carer_support'
  from (values
    ('GB', 'Carers UK Helpline',                      '0808 808 7777',  'https://www.carersuk.org/help-and-advice/helpline-and-other-support/', 'Mon–Fri 9am–6pm'),
    ('GB', 'Rethink Mental Illness advice (England)', '0808 801 0525',  'https://www.rethink.org/advice-and-information/about-our-advice-service/contacting-the-advice-service/', 'Mon–Fri 9.30am–4pm'),
    ('US', 'Caregiver Action Network Help Desk',      '(855) 227-3640', 'https://www.caregiveraction.org/helpdesk/', 'Mon–Fri 8am–7pm ET')
  ) as v(country_code, name, phone, url, hours)
 where not exists (
   select 1 from public.crisis_resources c
    where c.name = v.name and c.country_code = v.country_code
 );
