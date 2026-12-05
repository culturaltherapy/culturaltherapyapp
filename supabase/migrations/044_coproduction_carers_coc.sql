-- 044_coproduction_carers_coc.sql
--
-- Carers co-production code of conduct, written and signed off by the team on
-- 2026-12-05 (co-founder and safeguarding lead). The wording lives in
-- lib/copro/coc.ts. From now on carers must agree to it before starting,
-- asking to join or accepting an invitation to a carers co-production space,
-- exactly as lived experience members do (migration 042).
--
-- When either wording changes, bump the version here AND in lib/copro/coc.ts.

create or replace function public.copro_coc_version(p_network public.network_kind)
returns text
language sql
immutable
as $$
  select case p_network
    when 'lived_experience' then 'le-2026-12-04'
    when 'carers'           then 'carers-2026-12-05'
    else null
  end;
$$;

grant execute on function public.copro_coc_version(public.network_kind) to authenticated;

-- Check: should show le-2026-12-04 and carers-2026-12-05
select public.copro_coc_version('lived_experience') as lived_experience,
       public.copro_coc_version('carers')           as carers;
