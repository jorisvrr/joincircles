-- Verification and the Affiliate role.
--
-- Two separate things a name can carry:
--   * a role (members.designation): founder, affiliate or member. An Affiliate is an official partner or
--     representative of Circles and has exactly a member's permissions: no table, policy or staff check
--     reads 'affiliate'. Staff access stays in admin.staff, untouched by this.
--   * verification (admin.verifications): the team has confirmed who someone is. Any member can be
--     verified without their role changing.
-- Only the founder changes either, through the functions below, and each change is written to
-- admin.actions. Members can't write designation (they have no update grant on members) and can't
-- reach the admin schema at all.
begin;

-- Roles -------------------------------------------------------------------------------------------

alter table public.members drop constraint members_designation_check,
  add constraint members_designation_check check (designation in ('member', 'founder', 'affiliate'));

-- When, by whom and why the role was last set (the founder's own role is never set here).
create table admin.designations (
  member_id uuid primary key references public.members on delete cascade,
  designation text not null check (designation in ('member', 'affiliate')),
  set_at timestamptz not null default now(),
  set_by uuid not null,
  note text not null default '' check (length(note) <= 500)
);

-- Verification ------------------------------------------------------------------------------------

create table admin.verifications (
  member_id uuid primary key references public.members on delete cascade,
  verified_at timestamptz not null default now(),
  verified_by uuid not null,
  note text not null default '' check (length(note) <= 500)
);

alter table admin.designations enable row level security;
alter table admin.verifications enable row level security;
revoke all on admin.designations, admin.verifications from public, anon, authenticated;

-- The founder is verified from the start. Nobody else is, and nobody becomes an Affiliate here.
insert into admin.verifications (member_id, verified_by, note)
select id, id, 'Founder of Circles' from public.members where designation = 'founder'
on conflict (member_id) do nothing;

-- What an Affiliate may show on their profile ------------------------------------------------------

create function private.is_affiliate(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.id = uid and m.designation = 'affiliate' and m.status = 'active')
$$;

create table public.affiliate_profiles (
  member_id uuid primary key default auth.uid() references public.members on delete cascade,
  organisation text not null default '' check (length(organisation) <= 120),
  services text not null default '' check (length(services) <= 600),
  expertise text[] not null default '{}' check (cardinality(expertise) <= 12 and length(array_to_string(expertise, ',')) <= 400),
  places text not null default '' check (length(places) <= 200),
  website text not null default '' check (website = '' or website ~ '^https://[^[:space:]]{3,200}$'),
  offer text not null default '' check (length(offer) <= 800),
  updated_at timestamptz not null default now()
);
alter table public.affiliate_profiles enable row level security;
create trigger touch before update on public.affiliate_profiles for each row execute function private.touch();

-- Seen by members who may see the person, only while they are an Affiliate; written only by themselves.
create policy read on public.affiliate_profiles for select to authenticated using (
  member_id = (select auth.uid())
  or ((select private.is_active()) and private.is_affiliate(member_id) and private.visible((select auth.uid()), member_id)));
create policy own_insert on public.affiliate_profiles for insert to authenticated
  with check (member_id = (select auth.uid()) and (select private.may_edit()) and private.is_affiliate((select auth.uid())));
create policy own_update on public.affiliate_profiles for update to authenticated
  using (member_id = (select auth.uid()) and (select private.may_edit()))
  with check (member_id = (select auth.uid()) and private.is_affiliate((select auth.uid())));

-- Nothing beyond what is granted here: a new table in public otherwise picks up the platform's
-- default grants (truncate and others) for anon and authenticated.
revoke all on public.affiliate_profiles from public, anon, authenticated;
grant select on public.affiliate_profiles to authenticated;
grant insert (organisation, services, expertise, places, website, offer),
  update (organisation, services, expertise, places, website, offer) on public.affiliate_profiles to authenticated;

-- Backups hold all three (lib/backup-tables.mjs).
grant select on admin.designations, admin.verifications, public.affiliate_profiles to circles_backup;
create policy circles_backup on admin.designations for select to circles_backup using (true);
create policy circles_backup on admin.verifications for select to circles_backup using (true);
create policy circles_backup on public.affiliate_profiles for select to circles_backup using (true);

-- The directory: the same columns as before, and whether the person is verified. -------------------

create or replace view public.people with (security_barrier = true) as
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
  private.shows(p.show_gatherings, r.relation) as shows_gatherings,
  exists (select 1 from admin.verifications v where v.member_id = m.id) as verified
from public.members m
join public.profiles p on p.member_id = m.id
cross join lateral (select case when m.id = auth.uid() then 'self'
  when private.connected(auth.uid(), m.id) then 'connection' else 'member' end as relation) r
where m.status = 'active' and p.handle is not null and private.visible(auth.uid(), m.id);

-- Review room: the founder grants and withdraws both --------------------------------------------

create function admin.set_verified(member uuid, verified boolean, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := admin.require(array['founder']);
  m public.members;
begin
  select * into m from public.members where id = member for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if m.designation = 'founder' and not verified then
    raise exception 'The founder stays verified' using errcode = '42501';
  end if;
  if verified then
    if m.status not in ('onboarding', 'active', 'suspended') then
      raise exception 'Only a current member can be verified' using errcode = '22023';
    end if;
    insert into admin.verifications (member_id, verified_by, note) values (member, me, left(btrim(coalesce(note, '')), 500))
    on conflict (member_id) do nothing;
    if not found then return; end if;
    perform admin.log('member.verified', member, 'member', member, note);
  else
    delete from admin.verifications where member_id = member;
    if not found then return; end if;
    perform admin.log('member.unverified', member, 'member', member, note);
  end if;
end $$;

create function admin.set_designation(member uuid, new_designation text, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := admin.require(array['founder']);
  m public.members;
begin
  if new_designation not in ('member', 'affiliate') then raise exception 'Unknown role' using errcode = '22023'; end if;
  if member = me then raise exception 'You can''t change your own role' using errcode = '42501'; end if;
  select * into m from public.members where id = member for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if m.designation = 'founder' then raise exception 'The founder''s role can''t be changed' using errcode = '42501'; end if;
  if m.status not in ('onboarding', 'active', 'suspended') then
    raise exception 'Only a current member can have a role' using errcode = '22023';
  end if;
  if m.designation = new_designation then return; end if;
  update public.members set designation = new_designation where id = member;
  insert into admin.designations (member_id, designation, set_at, set_by, note)
  values (member, new_designation, now(), me, left(btrim(coalesce(note, '')), 500))
  on conflict (member_id) do update set designation = excluded.designation, set_at = excluded.set_at,
    set_by = excluded.set_by, note = excluded.note;
  perform admin.log(case when new_designation = 'affiliate' then 'member.affiliate' else 'member.member' end,
    member, 'member', member, note);
end $$;

-- The list gains two filters and two columns; the old one is replaced.
drop function admin.members(text, text, int);
create function admin.members(search text default '', only_status text default '', page int default 0,
  only_designation text default '', only_verified text default '')
returns table (id uuid, number int, full_name text, handle text, email text, status text, designation text, role text,
  cohort text, is_test boolean, onboarding_step text, last_seen_at timestamptz, invited_at timestamptz, joined_at timestamptz,
  status_changed_at timestamptz, verified boolean, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query
  select m.id, m.number, p.full_name, p.handle, u.email::text, m.status, m.designation,
    (select st.role from admin.staff st where st.user_id = m.id), m.cohort, m.is_test, m.onboarding_step,
    (select max(d.last_at) from private.activity d where d.member_id = m.id), m.invited_at, m.joined_at,
    m.status_changed_at, (v.member_id is not null), count(*) over ()
  from public.members m
  join public.profiles p on p.member_id = m.id
  join auth.users u on u.id = m.id
  left join admin.verifications v on v.member_id = m.id
  where (only_status = '' or m.status = only_status)
    and (only_designation = '' or m.designation = only_designation)
    and (only_verified = '' or (only_verified = 'yes') = (v.member_id is not null))
    and (search = '' or strpos(lower(p.full_name), lower(search)) > 0 or strpos(coalesce(p.handle, ''), lower(ltrim(search, '@'))) > 0
      or strpos(lower(u.email), lower(search)) > 0 or lower(m.cohort) = lower(search))
  order by m.number
  limit 50 offset greatest(page, 0) * 50;
end $$;

-- One member, now with when and by whom their role and verification were set.
create or replace function admin.member(member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return (select jsonb_build_object(
    'member', to_jsonb(m) || jsonb_build_object('email', u.email, 'last_sign_in_at', u.last_sign_in_at,
      'role', (select st.role from admin.staff st where st.user_id = m.id)),
    'profile', jsonb_build_object('full_name', p.full_name, 'handle', p.handle, 'headline', p.headline,
      'city', p.city, 'country', p.country),
    'marks', jsonb_build_object(
      'verified', (select jsonb_build_object('at', v.verified_at, 'by', (select bp.full_name from public.profiles bp where bp.member_id = v.verified_by),
        'note', v.note) from admin.verifications v where v.member_id = m.id),
      'designation', (select jsonb_build_object('at', d.set_at, 'by', (select bp.full_name from public.profiles bp where bp.member_id = d.set_by),
        'note', d.note) from admin.designations d where d.member_id = m.id)),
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

revoke all on function admin.set_verified(uuid, boolean, text), admin.set_designation(uuid, text, text),
  admin.members(text, text, int, text, text), admin.member(uuid) from public, anon, authenticated;
grant execute on function admin.set_verified(uuid, boolean, text), admin.set_designation(uuid, text, text),
  admin.members(text, text, int, text, text), admin.member(uuid) to circles_web;
revoke all on function private.is_affiliate(uuid) from public, anon;
grant execute on function private.is_affiliate(uuid) to authenticated;

commit;
