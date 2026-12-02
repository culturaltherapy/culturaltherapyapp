-- supabase/tests/check_moved_carer_prompts.sql
--
-- READ-ONLY CHECK. Changes nothing.
--
-- Before commit 40e87bb, saving prompts in Edit profile re-saved a member's
-- carer prompts as lived experience prompts. This lists any carer prompt
-- answers that are currently stored in the lived experience network.
--
-- Paste into the Supabase SQL Editor and click Run.
--   "Success. No rows returned" = nobody was affected.
--   Any rows = those answers need moving back (ask Claude for the fix query).

with carer_questions(question) as (
  values
    ('The moment I realised I''d become a carer, not just a relative, partner or friend…'),
    ('On an ordinary weekday in our home caring looks like…'),
    ('A cultural tradition that helps me hold it all together is…'),
    ('What I wish my spiritual fellowship or community understood about caring…'),
    ('As a carer at my family gatherings the question I''m most tired of being asked is…'),
    ('How I explain my caring role to family overseas…'),
    ('One of the greatest skills caring has taught me to need that I never expected is…'),
    ('Positive moments we still share, even on the hard days…'),
    ('What “looking after family” meant where I grew up, and what it means to me now…'),
    ('The kind of understanding and empathy I''m looking for from carers in my Tribe…'),
    ('The first time I had to fight to be heard on behalf of the person I cared for in a ward round or assessment…'),
    ('A time I had to explain our culture for a professional to understand us properly…'),
    ('When I sensed a professional had already decided who we were before they''d met us…'),
    ('How I respond when the person I care for is labelled as “aggressive”, “non-compliant” or “difficult”…'),
    ('When the system offers us care that clashes with our culture or spirituality, I…'),
    ('How my family''s beliefs about what''s really going on (spiritual, medical or both) shape the way I care…'),
    ('“What will people say?” How I protect the dignity of the person I care for when the community starts talking…'),
    ('Being the mediator for my family, the services and the person I care for feels like…'),
    ('How I hold my ground when relatives here or overseas think I''m doing it wrong…'),
    ('A time I believe the person I cared for was treated differently because of their race, and what I did about it…'),
    ('How I feel when I hear the police or a crisis team are on their way…'),
    ('A decision I made for the person I care for that I still regret…'),
    ('A time when caring meant putting my own health, work or relationships on hold…'),
    ('What it''s like to feel invisible and unappreciated as a carer, either by my family or the system…'),
    ('What being “the strong one” has really cost me…'),
    ('The anger or guilt I don''t say out loud…'),
    ('The moment I realised I needed someone to care for me too…')
)
select pp.user_id,
       p.alias,
       pp.question,
       pp.visibility,
       pp.created_at
  from public.profile_prompts pp
  join carer_questions cq on cq.question = pp.question
  left join public.profiles p on p.id = pp.user_id
 where pp.network = 'lived_experience'
 order by pp.created_at desc;
