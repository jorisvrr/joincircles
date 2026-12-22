-- Undo 202612220001_marks.sql: verification and the Affiliate role.
--
-- Not a migration: the CLI never runs this folder. Run it by hand in the SQL Editor only if the
-- feature has to be taken out of the database entirely. Rolling back the website alone does not need
-- it: the code before this change works with the migration in place (checked by running that
-- code's full browser suite against a migrated database).
--
-- What it removes for good: who is verified, who is an Affiliate (they become ordinary members),
-- and every Affiliate profile section. The audit entries in admin.actions stay, as audit should.
-- Export first if any of that might be wanted again (see "Before undoing" in docs/PLATFORM.md).
-- One transaction: if any statement fails, nothing changes.
begin;

-- Affiliates become members again, so the older rule on roles can come back.
update public.members set designation = 'member' where designation = 'affiliate';
alter table public.members drop constraint members_designation_check,
  add constraint members_designation_check check (designation in ('member', 'founder'));

-- The directory without the verified column. A view can't lose a column in place, so it is recreated
-- exactly as 202612180001_platform.sql made it, with the same grant.
drop view public.people;
create view public.people with (security_barrier = true) as
select m.id, m.number, m.designation, m.joined_at,
  p.handle, p.full_name, p.first_name, p.preferred_name, p.pronouns, p.headline, p.company, p.industry, p.city, p.region,
  p.country, p.country_code, p.specialties,
  p.bio, p.avatar_path, r.relation,
  case when private.shows(p.show_currently, r.relation) then p.currently end as currently,
  case when private.shows(p.show_communities, r.relation) then p.communities end as communities,
  case when private.shows(p.show_interests, r.relation) then p.interests end as interests,
  case when private.shows(p.show_open_to, r.relation) then p.open_to end as open_to,
  case when private.shows(p.show_open_to, r.relation) then nullif(p.looking_for, '') end as looking_for,
  case when private.shows(p.show_links, r.relation) then p.links end as links,
  private.shows(p.show_gatherings, r.relation) as shows_gatherings
from public.members m
join public.profiles p on p.member_id = m.id
cross join lateral (select case when m.id = auth.uid() then 'self'
  when private.connected(auth.uid(), m.id) then 'connection' else 'member' end as relation) r
where m.status = 'active' and p.handle is not null and private.visible(auth.uid(), m.id);
revoke all on public.people from public, anon, authenticated;
grant select on public.people to authenticated;

-- The review room's functions as 202612180002_admin.sql made them.
drop function admin.set_verified(uuid, boolean, text);
drop function admin.set_designation(uuid, text, text);
drop function admin.members(text, text, int, text, text);
create function admin.members(search text default '', only_status text default '', page int default 0)
returns table (id uuid, number int, full_name text, handle text, email text, status text, designation text, role text,
  cohort text, is_test boolean, onboarding_step text, last_seen_at timestamptz, invited_at timestamptz, joined_at timestamptz, status_changed_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query
  select m.id, m.number, p.full_name, p.handle, u.email::text, m.status, m.designation,
    (select st.role from admin.staff st where st.user_id = m.id), m.cohort, m.is_test, m.onboarding_step,
    (select max(d.last_at) from private.activity d where d.member_id = m.id), m.invited_at, m.joined_at,
    m.status_changed_at, count(*) over ()
  from public.members m
  join public.profiles p on p.member_id = m.id
  join auth.users u on u.id = m.id
  where (only_status = '' or m.status = only_status)
    and (search = '' or strpos(lower(p.full_name), lower(search)) > 0 or strpos(coalesce(p.handle, ''), lower(ltrim(search, '@'))) > 0
      or strpos(lower(u.email), lower(search)) > 0 or lower(m.cohort) = lower(search))
  order by m.number
  limit 50 offset greatest(page, 0) * 50;
end $$;
create or replace function admin.member(member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return (select jsonb_build_object(
    'member', to_jsonb(m) || jsonb_build_object('email', u.email, 'last_sign_in_at', u.last_sign_in_at,
      'role', (select st.role from admin.staff st where st.user_id = m.id)),
    'profile', jsonb_build_object('full_name', p.full_name, 'handle', p.handle, 'headline', p.headline,
      'city', p.city, 'country', p.country),
    'codes', coalesce((select jsonb_agg(to_jsonb(c) - 'member_id' - 'code_hash' order by c.created_at desc)
      from admin.access_codes c where c.member_id = m.id), '[]'),
    'emails', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'state', e.state, 'updated_at', e.updated_at)
      order by e.created_at desc) from admin.emails e where e.member_id = m.id), '[]'),
    'history', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'note', a.note,
      'created_at', a.created_at) order by a.created_at desc) from admin.actions a where a.target_member = m.id), '[]'),
    'reports', (select count(*) from public.reports r where r.subject = m.id))
  from public.members m join public.profiles p on p.member_id = m.id join auth.users u on u.id = m.id
  where m.id = member);
end $$;
revoke all on function admin.members(text, text, int), admin.member(uuid) from public, anon, authenticated;
grant execute on function admin.members(text, text, int), admin.member(uuid) to circles_web;

-- The new tables, with their policies and grants, and the helper only they used.
drop table public.affiliate_profiles;
drop table admin.verifications;
drop table admin.designations;
drop function private.is_affiliate(uuid);

commit;
