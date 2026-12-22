-- Private beta: settings staff can change, onboarding that can be resumed, announcements, feedback,
-- the member emails and their delivery, first-party figures, security records, export, retention and
-- backups of the member platform. Runs after 202612180002_admin.sql.
begin;
set local check_function_bodies = off;

-- First-party figures -----------------------------------------------------------------------------
-- How much, never what: totals per member per day. No page addresses, no search words, no message
-- text and no record of who looked at whom.

create table private.activity (
  member_id uuid not null references public.members on delete cascade,
  day date not null default current_date,
  sessions int not null default 1,
  profile_views int not null default 0,
  searches int not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (member_id, day)
);
create index on private.activity (day);
create table private.onboarding (
  member_id uuid not null references public.members on delete cascade,
  step text not null check (step in ('started', 'name', 'photo', 'place', 'work', 'about', 'interests', 'links',
    'preferences', 'card', 'finished')),
  at timestamptz not null default now(),
  primary key (member_id, step)
);
alter table private.activity enable row level security;
alter table private.onboarding enable row level security;

-- Called when Circles is opened, and for a profile or a search. A visit after half an hour of quiet
-- counts as a new session.
create function public.note_activity(what text default 'open') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_active() then return; end if;
  if what not in ('open', 'profile', 'search') then raise exception 'Unknown' using errcode = '22023'; end if;
  insert into private.activity as a (member_id, profile_views, searches)
    values (auth.uid(), (what = 'profile')::int, (what = 'search')::int)
  on conflict (member_id, day) do update set
    sessions = a.sessions + (a.last_at < now() - interval '30 minutes')::int,
    profile_views = least(a.profile_views + excluded.profile_views, 10000),
    searches = least(a.searches + excluded.searches, 10000), last_at = now();
end $$;

-- Settings, as members and staff see them ---------------------------------------------------------

create function public.platform_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(key, value) || jsonb_build_object('open', private.open_for(auth.uid()))
  from private.settings where key not in ('applications', 'invitation_days', 'invitations')
$$;
-- For the server itself: also before anyone has signed in.
create function admin.settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(key, value) from private.settings
$$;
create function admin.change_setting(setting text, new_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := admin.require(); before jsonb;
begin
  select value into before from private.settings where key = setting for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if jsonb_typeof(before) <> jsonb_typeof(new_value) or (setting = 'invitation_days'
    and ((new_value #>> '{}')::numeric not between 1 and 30 or (new_value #>> '{}')::numeric % 1 <> 0)) then
    raise exception 'That value doesn''t fit' using errcode = '22023';
  end if;
  if before = new_value then return; end if;
  update private.settings set value = new_value, updated_at = now(), updated_by = me where key = setting;
  perform admin.log('setting.changed', null, 'setting', null, setting || ': ' || (before #>> '{}') || ' to ' || (new_value #>> '{}'));
end $$;

-- Setting up a profile ----------------------------------------------------------------------------

-- Saves where the member has got to, so they can stop and carry on later, on any device.
create function public.onboarding_reached(done text, next text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.status(auth.uid()) <> 'onboarding' or not private.may_edit() then
    raise exception 'Not available' using errcode = '42501';
  end if;
  update public.members set onboarding_step = next where id = auth.uid();
  insert into private.onboarding (member_id, step) values (auth.uid(), done) on conflict do nothing;
end $$;

-- The member enters Circles: from here others can find them, as far as their own choices allow.
create function public.finish_onboarding() returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  if private.status(auth.uid()) <> 'onboarding' or not private.may_edit() then
    raise exception 'Not available' using errcode = '42501';
  end if;
  select * into p from public.profiles where member_id = auth.uid();
  if p.first_name = '' or p.handle is null then raise exception 'Add your name and username first' using errcode = 'P0001'; end if;
  if p.city = '' or p.country_code = '' then raise exception 'Add your city and country first' using errcode = 'P0001'; end if;
  if p.headline = '' then raise exception 'Add what you do first' using errcode = 'P0001'; end if;
  update public.members set status = 'active', joined_at = now(), status_changed_at = now() where id = auth.uid();
  insert into private.onboarding (member_id, step) values (auth.uid(), 'card'), (auth.uid(), 'finished') on conflict do nothing;
  perform private.notify(auth.uid(), 'membership', 'membership.welcome', null, auth.uid(), '/app/account');
end $$;

-- Discovery ---------------------------------------------------------------------------------------

-- Connections a member and each of these people both have, and that the member may see.
create function private.mutuals(viewer uuid, other uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from (select case when requester = viewer then addressee else requester end as id from public.connections
      where status = 'accepted' and viewer in (requester, addressee)) a
    join (select case when requester = other then addressee else requester end as id from public.connections
      where status = 'accepted' and other in (requester, addressee)) b using (id)
  where private.visible(viewer, a.id) and private.visible(other, a.id)
$$;
create function private.mutual_count(other uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from private.mutuals(auth.uid(), other)
$$;
create function public.mutual_connections(other uuid) returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active() or not private.visible(auth.uid(), other) then return; end if;
  return query select private.mutuals(auth.uid(), other) limit 50;
end $$;

-- Search over the directory. It runs as the member, on the view that already hides what they may not
-- see, so a hidden section can't be found by searching for it. Alphabetical; nobody is ranked.
create function public.find_people(words text default '', in_community text default '', with_interest text default '',
  in_country text default '', in_city text default '', in_industry text default '', with_mutual boolean default false,
  after_name text default '', after_id uuid default null)
returns table (id uuid, mutual int)
language plpgsql stable security invoker set search_path = '' as $$
declare terms text[] := array(select '%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%'
  from unnest(regexp_split_to_array(lower(btrim(left(words, 100))), '\s+')) t where t <> '');
begin
  if not private.enabled('discovery') then return; end if;
  return query
  select f.id, f.n from (
    select p.id, lower(p.full_name) as name, private.mutual_count(p.id) as n
    from public.people p
    where p.relation <> 'self'
      and (in_community = '' or p.communities @> array[in_community])
      and (with_interest = '' or p.interests @> array[with_interest])
      and (in_country = '' or p.country_code = in_country)
      and (in_city = '' or strpos(lower(p.city), lower(in_city)) > 0)
      and (in_industry = '' or p.industry = in_industry)
      and lower(concat_ws(' ', p.full_name, p.preferred_name, '@' || p.handle, p.headline, p.company, p.industry, p.city,
        p.region, p.country, array_to_string(p.specialties, ' '), array_to_string(p.interests, ' '),
        (select string_agg(c.name, ' ') from public.communities c where c.slug = any (p.communities)))) like all (terms)
  ) f
  where (not with_mutual or f.n > 0) and (after_id is null or (f.name, f.id) > (lower(after_name), after_id))
  order by f.name, f.id limit 31;
end $$;

-- The feed: everything the member may read, or only their connections, people near them, or what they
-- saved. Newest first and nothing else: no ranking.
create function public.feed(scope text default 'all', before timestamptz default null, most int default 20) returns setof uuid
language sql stable security invoker set search_path = '' as $$
  select p.id from public.posts p
  where private.enabled('feed') and (before is null or p.created_at < before) and case scope
    when 'connections' then p.author = auth.uid() or private.connected(auth.uid(), p.author)
    when 'near' then exists (select 1 from public.people a, public.profiles me where me.member_id = auth.uid() and a.id = p.author
      and me.country_code <> '' and a.country_code = me.country_code)
    when 'saved' then exists (select 1 from public.saved_posts s where s.post_id = p.id)
    else scope = 'all' end
  order by p.created_at desc limit least(greatest(most, 1), 50)
$$;

-- People this member may like to know, each with the reason: what the two of them really share.
create function public.introductions(most int default 3) returns table (id uuid, shared_communities text[],
  shared_interests text[], same_city boolean, mutual int)
language sql stable security invoker set search_path = '' as $$
  with me as (select communities, interests, city, country_code from public.profiles where member_id = auth.uid()),
  others as (
    select p.id, array(select unnest(p.communities) intersect select unnest(me.communities)) as c,
      array(select unnest(p.interests) intersect select unnest(me.interests)) as i,
      me.city <> '' and p.city = me.city and p.country_code = me.country_code as here,
      private.mutual_count(p.id) as n
    from public.people p, me
    where p.relation = 'member' and private.enabled('discovery') and not exists (select 1 from public.connections k
      where auth.uid() in (k.requester, k.addressee) and p.id in (k.requester, k.addressee)))
  select o.id, o.c, o.i, o.here, o.n from others o
  where cardinality(o.c) + cardinality(o.i) > 0 or o.here or o.n > 0
  -- A different few each day, rather than the same faces on top.
  order by (o.n > 0) desc, md5(o.id::text || current_date::text) limit least(greatest(most, 1), 12)
$$;

-- Announcements -----------------------------------------------------------------------------------

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 4000),
  cohort text not null default '' check (length(cohort) <= 40),
  -- Also as an email, to members who want news from Circles.
  by_email boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
alter table public.announcements enable row level security;
create function private.my_cohort() returns text language sql stable security definer set search_path = '' as $$
  select cohort from public.members where id = auth.uid()
$$;
create policy addressed on public.announcements for select to authenticated using (
  (select private.is_active()) and withdrawn_at is null and (cohort = '' or cohort = (select private.my_cohort())));

create function admin.announce(title text, body text, cohort text default '', by_email boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := admin.require(); a public.announcements; who uuid; n int := 0;
begin
  insert into public.announcements (title, body, cohort, by_email, created_by)
    values (btrim(title), btrim(body), btrim(coalesce(cohort, '')), by_email, me)
    returning * into a;
  for who in select m.id from public.members m where m.status = 'active' and (a.cohort = '' or m.cohort = a.cohort) loop
    perform private.notify(who, 'announcements', 'announcement.published', null, a.id, '/app/announcements/' || a.id);
    n := n + 1;
  end loop;
  perform admin.log('announcement.published', null, 'announcement', a.id, a.title);
  return jsonb_build_object('id', a.id, 'members', n);
end $$;
create function admin.withdraw_announcement(announcement uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require();
  update public.announcements set withdrawn_at = now() where id = announcement and withdrawn_at is null;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  delete from public.notifications where kind = 'announcement.published' and subject_id = announcement;
  perform admin.log('announcement.withdrawn', null, 'announcement', announcement, '');
end $$;
create function admin.announcements() returns table (id uuid, title text, body text, cohort text, by_email boolean,
  created_at timestamptz, withdrawn_at timestamptz, seen bigint, sent bigint, emailed bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query select a.id, a.title, a.body, a.cohort, a.by_email, a.created_at, a.withdrawn_at,
    count(n.id) filter (where n.read_at is not null), count(n.id),
    (select count(*) from admin.emails e where e.kind = 'announcement' and e.about = a.id::text and e.state in ('sent', 'delayed', 'delivered'))
    from public.announcements a left join public.notifications n on n.subject_id = a.id and n.kind = 'announcement.published'
    group by a.id order by a.created_at desc limit 50;
end $$;

-- Feedback ----------------------------------------------------------------------------------------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  member_id uuid default auth.uid() references public.members on delete set null,
  kind text not null check (kind in ('general', 'bug', 'idea', 'usability', 'survey')),
  body text not null default '' check (length(body) <= 4000),
  rating int check (rating between 1 and 5),
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object' and length(answers::text) <= 3000),
  screenshots text[] not null default '{}' check (cardinality(screenshots) <= 3 and private.own_paths(screenshots, member_id)),
  -- Added by the app so a problem can be found again: no address, no identifiers.
  screen text not null default '' check (screen ~ '^(/app[a-z0-9/:_-]*)?$' and length(screen) <= 100),
  device text not null default '' check (length(device) <= 40),
  browser text not null default '' check (length(browser) <= 60),
  version text not null default '' check (length(version) <= 40),
  created_at timestamptz not null default now(),
  -- The rest is for staff and isn't readable by members.
  status text not null default 'new' check (status in ('new', 'planned', 'in_progress', 'resolved', 'declined')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  staff_note text not null default '' check (length(staff_note) <= 2000),
  updated_at timestamptz not null default now(),
  check (length(btrim(body)) > 0 or kind = 'survey')
);
create index on public.feedback (status, created_at desc);
alter table public.feedback enable row level security;
create policy own on public.feedback for select to authenticated using (member_id = (select auth.uid()));
create policy own_insert on public.feedback for insert to authenticated
  with check (member_id = (select auth.uid()) and (select private.is_active()) and (kind <> 'survey' or (select private.enabled('survey'))));
create function private.feedback_sent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform private.throttle('feedback', 20, interval '1 day'); return null; end $$;
create trigger sent after insert on public.feedback for each row execute function private.feedback_sent();
create trigger touch before update on public.feedback for each row execute function private.touch();

create function admin.feedback(only_status text default '', only_kind text default '') returns table (id uuid, kind text,
  body text, rating int, answers jsonb, screenshots text[], screen text, device text, browser text, version text,
  created_at timestamptz, status text, priority text, staff_note text, member uuid, member_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query select f.id, f.kind, f.body, f.rating, f.answers, f.screenshots, f.screen, f.device, f.browser, f.version,
    f.created_at, f.status, f.priority, f.staff_note, f.member_id, p.full_name
    from public.feedback f left join public.profiles p on p.member_id = f.member_id
    where (only_status = '' or f.status = only_status or (only_status = 'open' and f.status in ('new', 'planned', 'in_progress')))
      and (only_kind = '' or f.kind = only_kind)
    order by case f.priority when 'high' then 0 when 'normal' then 1 else 2 end, f.created_at desc limit 200;
end $$;
create function admin.update_feedback(feedback uuid, new_status text, new_priority text, new_kind text, note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require();
  update public.feedback f set status = new_status, priority = new_priority, staff_note = left(coalesce(note, ''), 2000),
    kind = case when f.kind = 'survey' then f.kind else new_kind end where f.id = feedback;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  perform admin.log('feedback.updated', null, 'feedback', feedback, new_status || ', ' || new_priority);
end $$;

-- Emails to members, and what became of them ------------------------------------------------------

create table admin.emails (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members on delete cascade,
  kind text not null check (kind in ('access', 'welcome', 'password', 'security', 'announcement', 'updates')),
  -- What this one is about, so the same thing is never sent twice.
  about text not null default '' check (length(about) <= 80),
  state text not null default 'sending' check (state in ('sending', 'sent', 'failed', 'delayed', 'delivered', 'bounced', 'complained')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index emails_once on admin.emails (member_id, kind, about) where about <> '';
create index on admin.emails (created_at desc);
alter table admin.emails enable row level security;

create function admin.queue_email(member uuid, what text, regarding text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  -- A bounced or complained-about address isn't written to again, except when staff invite once more.
  if what <> 'access' and exists (select 1 from admin.emails e where e.member_id = member and e.state = 'complained') then return null; end if;
  insert into admin.emails (member_id, kind, about) values (member, what, regarding)
    on conflict (member_id, kind, about) where about <> '' do nothing returning id into made;
  return made;
end $$;
create function admin.email_result(email uuid, ok boolean) returns void
language sql security definer set search_path = '' as $$
  update admin.emails set state = case when ok then 'sent' else 'failed' end, updated_at = now() where id = email and state = 'sending'
$$;
-- What the provider reports later. A late report never undoes a final one.
create function admin.email_event(email uuid, report text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if report not in ('failed', 'delayed', 'delivered', 'bounced', 'complained') then raise exception 'Unknown report'; end if;
  update admin.emails set state = report, updated_at = now() where id = email and case report
    when 'delayed' then state in ('sending', 'sent') when 'failed' then state in ('sending', 'sent', 'delayed')
    when 'delivered' then state in ('sending', 'sent', 'delayed', 'failed')
    when 'bounced' then state not in ('bounced', 'complained') else state <> 'complained' end;
  return found and report = 'bounced';
end $$;

-- Members who asked for an email when something waits: unread for an hour, and they haven't been back.
create function admin.claim_updates() returns table (member uuid, address text, first_name text, waiting int, key text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select n.recipient, count(*)::int as n, max(n.created_at) as newest from public.notifications n
    join public.members m on m.id = n.recipient and m.status = 'active'
    join public.member_settings s on s.member_id = n.recipient and s.email_updates
    where n.read_at is null and n.emailed_at is null and n.created_at between now() - interval '3 days' and now() - interval '1 hour'
      and not exists (select 1 from private.activity a where a.member_id = n.recipient and a.last_at > n.created_at)
      and not exists (select 1 from admin.emails e where e.member_id = n.recipient and e.kind = 'updates'
        and e.created_at > now() - interval '20 hours')
    group by n.recipient limit 50
  ), marked as (
    update public.notifications n set emailed_at = now() from due where n.recipient = due.recipient
      and n.read_at is null and n.emailed_at is null returning n.recipient
  )
  select d.recipient, lower(u.email), p.first_name, d.n, to_char(d.newest at time zone 'utc', 'YYYYMMDDHH24MISS')
  from due d join auth.users u on u.id = d.recipient join public.profiles p on p.member_id = d.recipient
  where d.recipient in (select recipient from marked);
end $$;

-- Who still has to receive an announcement by email. The email record keeps it to once per person.
create function admin.unsent_announcements() returns table (member uuid, address text, about text, title text, body text)
language sql stable security definer set search_path = '' as $$
  select m.id, lower(u.email), a.id::text, a.title, a.body from public.announcements a
  join public.members m on m.status = 'active' and (a.cohort = '' or m.cohort = a.cohort) and m.joined_at < a.created_at
  join public.member_settings s on s.member_id = m.id and s.notify_announcements
  join auth.users u on u.id = m.id
  where a.by_email and a.withdrawn_at is null and a.created_at > now() - interval '3 days'
    and not exists (select 1 from admin.emails e where e.member_id = m.id and e.kind = 'announcement' and e.about = a.id::text)
  order by a.created_at, m.number limit 25
$$;

-- Push: the newest notification of each member that hasn't been pushed, for every device they turned it on for.
-- Without recipients, whoever has one from the last few minutes.
create function admin.push_due(recipients uuid[]) returns table (subscription uuid, endpoint text, p256dh text, auth text,
  preview text, category text, kind text, actor text, link text)
language sql security definer set search_path = '' as $$
  with marked as (
    update public.notifications n set pushed_at = now() where (recipients is null or n.recipient = any (recipients)) and n.pushed_at is null
      and n.created_at > now() - interval '5 minutes' returning n.recipient, n.category, n.kind, n.actor, n.link, n.created_at
  ), latest as (select distinct on (m.recipient) m.* from marked m order by m.recipient, m.created_at desc)
  select s.id, s.endpoint, s.p256dh, s.auth, ms.preview, l.category, l.kind, p.full_name, l.link
  from latest l join public.member_settings ms on ms.member_id = l.recipient and ms.push
  join public.push_subscriptions s on s.member_id = l.recipient
  left join public.profiles p on p.member_id = l.actor
$$;
create function admin.push_message(recipient uuid) returns table (subscription uuid, endpoint text, p256dh text, auth text, preview text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.endpoint, s.p256dh, s.auth, ms.preview from public.push_subscriptions s
  join public.member_settings ms on ms.member_id = s.member_id and ms.push and ms.notify_messages
  where s.member_id = recipient
$$;
create function admin.push_gone(subscription uuid) returns void
language sql security definer set search_path = '' as $$ delete from public.push_subscriptions where id = subscription $$;

-- Signing in, passwords and security records ------------------------------------------------------

create table admin.auth_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('signin', 'signin.refused', 'signin.limited', 'code.refused', 'code.used',
    'password.requested', 'password.changed', 'signout.everywhere', 'data.exported', 'account.deleted')),
  member_id uuid,
  -- A short keyed code for where it came from, so repeated attempts can be recognised. Never an address.
  source text not null default '' check (length(source) <= 16)
);
create index on admin.auth_events (at desc);
create index on admin.auth_events (member_id, at desc);
alter table admin.auth_events enable row level security;

-- `who` is a member's id, or the email address someone typed: that is looked up and never stored.
create function admin.note_auth(what text, who text, source text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into admin.auth_events (kind, member_id, source) values (what,
    case when who ~ '^[0-9a-f-]{36}$' then who::uuid
      else (select m.id from public.members m join auth.users u on u.id = m.id where lower(u.email) = lower(btrim(who))) end,
    left(coalesce(source, ''), 16));
end $$;
-- The member behind an address, for a password link: only someone who has opened their account.
create function admin.recoverable(address text) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.members m join auth.users u on u.id = m.id
  where lower(u.email) = lower(btrim(address)) and m.status in ('onboarding', 'active')
$$;
create function admin.auth_history(page int default 0) returns table (at timestamptz, kind text, member uuid,
  member_name text, source text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query select e.at, e.kind, e.member_id, p.full_name, e.source from admin.auth_events e
    left join public.profiles p on p.member_id = e.member_id order by e.id desc limit 50 offset greatest(page, 0) * 50;
end $$;

-- Errors in the platform's own code, as totals per day: where and what kind, never the content.
create table admin.errors (
  day date not null default current_date,
  place text not null check (length(place) <= 120),
  reason text not null check (length(reason) <= 80),
  total int not null default 1,
  last_at timestamptz not null default now(),
  primary key (day, place, reason)
);
alter table admin.errors enable row level security;
create function admin.count_error(place text, reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from admin.errors where day = current_date) > 500 then return; end if;
  insert into admin.errors as e (place, reason) values (left(count_error.place, 120), left(count_error.reason, 80))
    on conflict (day, place, reason) do update set total = e.total + 1, last_at = now();
end $$;

create function admin.operations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return jsonb_build_object(
    'errors', coalesce((select jsonb_agg(to_jsonb(x)) from (select day, place, reason, total, last_at from admin.errors
      where day > current_date - 14 order by last_at desc limit 50) x), '[]'),
    'failed_signins', (select count(*) from admin.auth_events where kind in ('signin.refused', 'code.refused') and at > now() - interval '1 day'),
    'limited', (select count(*) from admin.auth_events where kind = 'signin.limited' and at > now() - interval '1 day'),
    'emails', coalesce((select jsonb_agg(to_jsonb(x)) from (select e.id, e.kind, e.state, e.updated_at, e.member_id as member,
      p.full_name as name from admin.emails e join public.profiles p on p.member_id = e.member_id
      where e.state in ('failed', 'bounced', 'complained') and e.updated_at > now() - interval '30 days'
      order by e.updated_at desc limit 50) x), '[]'),
    'database_bytes', pg_database_size(current_database()),
    'storage', coalesce((select jsonb_object_agg(bucket_id, n) from (select bucket_id, jsonb_build_object('files', count(*),
      'bytes', coalesce(sum((metadata ->> 'size')::bigint), 0)) as n from storage.objects group by bucket_id) b), '{}'));
end $$;

-- Staff, testers and invitations ------------------------------------------------------------------

create function admin.set_role(member uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require(array['founder']);
  if member = admin.actor() then raise exception 'You can''t change your own role' using errcode = '42501'; end if;
  if not exists (select 1 from public.members where id = member and status = 'active') then
    raise exception 'Only an active member can have a role' using errcode = '22023';
  end if;
  if new_role = '' then
    delete from admin.staff where user_id = member;
  elsif new_role in ('admin', 'moderator', 'concierge') then
    insert into admin.staff (user_id, role) values (member, new_role) on conflict (user_id) do update set role = new_role, granted_at = now();
  else raise exception 'Unknown role' using errcode = '22023';
  end if;
  perform admin.log('role.changed', member, 'member', member, coalesce(nullif(new_role, ''), 'none'));
end $$;
create function admin.describe_member(member uuid, new_cohort text, test boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require();
  update public.members set cohort = btrim(new_cohort), is_test = test where id = member;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  perform admin.log('member.described', member, 'member', member, btrim(new_cohort) || case when test then ' (test account)' else '' end);
end $$;

-- Everyone invited, and approved applicants who could be.
create function admin.invitations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return jsonb_build_object(
    'open', coalesce((select jsonb_agg(to_jsonb(x) order by x.invited_at desc) from (
      select m.id, m.status, m.cohort, m.invited_at, m.onboarding_step, p.full_name, lower(u.email) as email, c.expires_at,
        c.attempts >= 5 as locked, c.revoked_at is not null as withdrawn, c.used_at,
        (select e.state from admin.emails e where e.member_id = m.id and e.kind = 'access' order by e.created_at desc limit 1) as email_state
      from public.members m join public.profiles p on p.member_id = m.id join auth.users u on u.id = m.id
      left join lateral (select * from admin.access_codes ac where ac.member_id = m.id order by ac.created_at desc limit 1) c on true
      where m.status in ('invited', 'onboarding') limit 200) x), '[]'),
    'approved', coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (
      select a.id, a."fullName" as name, a.email, a.role, a.city, a.country from intake.applications a
      where a.status = 'Approved' and not exists (select 1 from public.members m where m.application_id = a.id)
        and not exists (select 1 from auth.users u join public.members m on m.id = u.id where lower(u.email) = lower(a.email))
      limit 200) x), '[]'),
    'cohorts', coalesce((select jsonb_agg(distinct m.cohort) from public.members m where m.cohort <> ''), '[]'));
end $$;

-- Figures -----------------------------------------------------------------------------------------

-- Totals over a period, for members who aren't on the team and aren't test accounts. Dates are UTC.
-- Every figure comes from what the platform needs anyway, plus the daily totals above.
create function admin.analytics(since date, until date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a timestamptz := since; b timestamptz := until + 1; result jsonb;
begin
  perform admin.require();
  if until < since or until - since > 400 then raise exception 'Choose a period of up to 400 days' using errcode = '22023'; end if;
  with who as (select m.* from public.members m where not m.is_test and not exists (select 1 from admin.staff s where s.user_id = m.id)),
  days as (select generate_series(since, until, interval '1 day')::date as day),
  act as (select x.* from private.activity x join who on who.id = x.member_id),
  steps as (select o.* from private.onboarding o join who on who.id = o.member_id),
  firsts as (
    select w.id, w.joined_at,
      (select min(c.responded_at) from public.connections c where c.status = 'accepted' and w.id in (c.requester, c.addressee)) as connected_at,
      (select min(m.created_at) from public.messages m where m.sender = w.id) as wrote_at,
      least((select min(c.responded_at) from public.connections c where c.status = 'accepted' and w.id in (c.requester, c.addressee)),
        (select min(m.created_at) from public.messages m where m.sender = w.id), (select min(p.created_at) from public.posts p where p.author = w.id),
        (select min(c.created_at) from public.comments c where c.author = w.id),
        (select min(g.created_at) from public.gathering_guests g where g.member_id = w.id and g.state = 'attending')) as first_at
    from who w where w.joined_at is not null),
  talks as (
    select c.id, min(m.created_at) as started, (array_agg(m.sender order by m.created_at))[1] as opener,
      count(distinct m.sender) as speakers, c.member_low, c.member_high
    from public.conversations c join public.messages m on m.conversation_id = c.id
    where c.member_low in (select id from who) and c.member_high in (select id from who) group by c.id),
  recent as (select * from talks where started >= a and started < b),
  contributed as (
    select author as id from public.posts where created_at >= a and created_at < b
    union select author from public.comments where created_at >= a and created_at < b
    union select sender from public.messages where created_at >= a and created_at < b
    union select host from public.gatherings where created_at >= a and created_at < b)
  select jsonb_build_object(
    'members', jsonb_build_object('active', (select count(*) from who where status = 'active'),
      'onboarding', (select count(*) from who where status = 'onboarding'), 'invited', (select count(*) from who where status = 'invited'),
      'left_out', (select count(*) from public.members m where m.id not in (select id from who))),
    'acquisition', jsonb_build_object(
      'received', (select count(*) from intake.applications where created_at >= a and created_at < b),
      'approved', (select count(distinct application_id) from intake.history where status = 'Approved' and created_at >= a and created_at < b),
      'invited', (select count(*) from who w where exists (select 1 from admin.access_codes c where c.member_id = w.id and c.created_at >= a and c.created_at < b)),
      'redeemed', (select count(*) from steps where step = 'started' and at >= a and at < b),
      'finished', (select count(*) from steps where step = 'finished' and at >= a and at < b),
      'minutes', (select round(extract(epoch from percentile_cont(0.5) within group (order by f.at - s.at)) / 60)
        from steps s join steps f on f.member_id = s.member_id and f.step = 'finished' where s.step = 'started' and s.at >= a and s.at < b)),
    'steps', (select coalesce(jsonb_object_agg(step, n), '{}') from (select o.step, count(*) as n from steps o
      where o.member_id in (select member_id from steps where step = 'started' and at >= a and at < b) group by o.step) x),
    'stopped_at', (select coalesce(jsonb_object_agg(onboarding_step, n), '{}') from (select w.onboarding_step, count(*) as n from who w
      where w.status = 'onboarding' and not exists (select 1 from steps o where o.member_id = w.id and o.at > now() - interval '1 day')
      group by w.onboarding_step) x),
    'daily', (select jsonb_agg(jsonb_build_object('day', d.day,
        'active', (select count(*) from act where act.day = d.day),
        'posts', (select count(*) from public.posts p where p.created_at >= d.day and p.created_at < d.day + 1 and p.author in (select id from who)),
        'messages', (select count(*) from public.messages m where m.created_at >= d.day and m.created_at < d.day + 1 and m.sender in (select id from who)),
        'joined', (select count(*) from who w where w.joined_at >= d.day and w.joined_at < d.day + 1)) order by d.day) from days d),
    'engagement', jsonb_build_object(
      'active_today', (select count(*) from act where day = current_date),
      'active_week', (select count(distinct member_id) from act where day > current_date - 7),
      'active_period', (select count(distinct member_id) from act where day between since and until),
      'returning', (select count(*) from (select member_id from act where day between since and until group by member_id having count(*) > 1) x),
      'sessions', (select coalesce(sum(sessions), 0) from act where day between since and until),
      'active_days', (select count(*) from act where day between since and until),
      'profile_views', (select coalesce(sum(profile_views), 0) from act where day between since and until),
      'searches', (select coalesce(sum(searches), 0) from act where day between since and until),
      'requests', (select count(*) from public.connections where created_at >= a and created_at < b and requester in (select id from who)),
      'accepted', (select count(*) from public.connections where status = 'accepted' and responded_at >= a and responded_at < b and requester in (select id from who)),
      'posts', (select count(*) from public.posts where created_at >= a and created_at < b and author in (select id from who)),
      'comments', (select count(*) from public.comments where created_at >= a and created_at < b and author in (select id from who)),
      'conversations', (select count(*) from recent),
      'gatherings', (select count(*) from public.gatherings where created_at >= a and created_at < b and host in (select id from who)),
      'attending', (select count(*) from public.gathering_guests where state = 'attending' and updated_at >= a and updated_at < b and member_id in (select id from who))),
    -- Back on that exact day or later, among members who joined at least that long ago.
    'retention', (select jsonb_agg(jsonb_build_object('day', n, 'members', (select count(*) from who where joined_at < now() - make_interval(days => n)),
        'back', (select count(*) from who where joined_at < now() - make_interval(days => n)
          and exists (select 1 from act where act.member_id = who.id and act.day >= who.joined_at::date + n))) order by n)
      from unnest(array[1, 7, 14, 30]) n),
    'inactive', (select count(*) from who where status = 'active' and not exists (select 1 from act where act.member_id = who.id and act.day > current_date - 14)),
    'connection', jsonb_build_object(
      'joined', (select count(*) from firsts where joined_at >= a and joined_at < b),
      'connected', (select count(*) from firsts where joined_at >= a and joined_at < b and connected_at is not null),
      'hours_to_connection', (select round((extract(epoch from percentile_cont(0.5) within group (order by connected_at - joined_at)) / 3600)::numeric, 1)
        from firsts where joined_at >= a and joined_at < b and connected_at is not null),
      'hours_to_conversation', (select round((extract(epoch from percentile_cont(0.5) within group (order by wrote_at - joined_at)) / 3600)::numeric, 1)
        from firsts where joined_at >= a and joined_at < b and wrote_at is not null),
      'openers', (select count(distinct opener) from recent), 'answered', (select count(distinct opener) from recent where speakers = 2),
      'reciprocal', (select count(*) from recent where speakers = 2),
      'accepted', (select count(*) from public.connections c where c.status = 'accepted' and c.responded_at >= a and c.responded_at < b
        and c.requester in (select id from who) and c.addressee in (select id from who)),
      'talked', (select count(*) from public.connections c where c.status = 'accepted' and c.responded_at >= a and c.responded_at < b
        and exists (select 1 from talks t where t.member_low = least(c.requester, c.addressee) and t.member_high = greatest(c.requester, c.addressee))),
      'interacted', (select count(*) from firsts where first_at is not null),
      'back_after', (select count(*) from firsts f where f.first_at is not null and exists (select 1 from act where act.member_id = f.id and act.day > f.first_at::date)),
      'contributed', (select count(*) from who where id in (select id from contributed)),
      'only_browsed', (select count(distinct act.member_id) from act where act.day between since and until and act.member_id not in (select id from contributed))))
  into result;
  return result;
end $$;

-- A member's own copy of everything --------------------------------------------------------------

-- What Circles holds about whoever asks, as one document. Other people appear by the name and username
-- they show anyway; messages others wrote are theirs, so only this member's own are included.
create function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or private.status(me) not in ('onboarding', 'active', 'suspended') then raise exception 'Not available' using errcode = '42501'; end if;
  perform private.throttle('export', 5, interval '1 day');
  return jsonb_build_object('exported_at', now(),
    'account', (select jsonb_build_object('email', u.email, 'membership', m.number, 'status', m.status, 'designation', m.designation,
      'invited_at', m.invited_at, 'joined_at', m.joined_at, 'privacy_notice', m.notice_version, 'privacy_notice_at', m.notice_at) from public.members m join auth.users u on u.id = m.id where m.id = me),
    'profile', (select to_jsonb(p) - 'member_id' from public.profiles p where p.member_id = me),
    'settings', (select to_jsonb(s) - 'member_id' from public.member_settings s where s.member_id = me),
    'connections', coalesce((select jsonb_agg(jsonb_build_object('name', p.full_name, 'username', p.handle, 'status', c.status,
      'asked_by_me', c.requester = me, 'note', case when c.requester = me then c.note end, 'created_at', c.created_at) order by c.created_at)
      from public.connections c join public.profiles p on p.member_id = case when c.requester = me then c.addressee else c.requester end
      where me in (c.requester, c.addressee)), '[]'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('username', p.handle, 'at', b.created_at)) from public.blocks b
      join public.profiles p on p.member_id = b.blocked where b.blocker = me), '[]'),
    'posts', coalesce((select jsonb_agg(to_jsonb(x) - 'author' order by x.created_at) from public.posts x where x.author = me), '[]'),
    'comments', coalesce((select jsonb_agg(to_jsonb(x) - 'author' order by x.created_at) from public.comments x where x.author = me), '[]'),
    'reactions', coalesce((select jsonb_agg(to_jsonb(x) - 'member_id') from public.post_reactions x where x.member_id = me), '[]'),
    'saved_posts', coalesce((select jsonb_agg(to_jsonb(x) - 'member_id') from public.saved_posts x where x.member_id = me), '[]'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('to', p.handle, 'body', x.body, 'photo', x.media_path,
      'created_at', x.created_at, 'deleted_at', x.deleted_at) order by x.created_at) from public.messages x
      join public.conversations c on c.id = x.conversation_id
      join public.profiles p on p.member_id = case when c.member_low = me then c.member_high else c.member_low end
      where x.sender = me), '[]'),
    'gatherings_hosted', coalesce((select jsonb_agg((to_jsonb(g) - 'host') || jsonb_build_object('place', d.place, 'arrangements', d.arrangements))
      from public.gatherings g left join public.gathering_details d on d.gathering_id = g.id where g.host = me), '[]'),
    'gatherings', coalesce((select jsonb_agg(jsonb_build_object('title', g.title, 'starts_at', g.starts_at, 'state', gg.state, 'note', gg.note))
      from public.gathering_guests gg join public.gatherings g on g.id = gg.gathering_id where gg.member_id = me), '[]'),
    'plans', coalesce((select jsonb_agg(to_jsonb(x) - 'member_id') from public.plans x where x.member_id = me), '[]'),
    'concierge_requests', coalesce((select jsonb_agg(to_jsonb(x) - 'member_id') from public.concierge_requests x where x.member_id = me), '[]'),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'body', x.body, 'rating', x.rating, 'answers', x.answers,
      'created_at', x.created_at)) from public.feedback x where x.member_id = me), '[]'),
    'reports_made', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'reason', x.reason, 'note', x.note, 'created_at', x.created_at))
      from public.reports x where x.reporter = me), '[]'),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'created_at', x.created_at, 'read_at', x.read_at))
      from public.notifications x where x.recipient = me), '[]'),
    'use', coalesce((select jsonb_agg(to_jsonb(x) - 'member_id' order by x.day) from private.activity x where x.member_id = me), '[]'));
end $$;

-- The encrypted copy of members' photos is a scheduled task of its own.
alter table intake.tasks drop constraint tasks_task_check,
  add constraint tasks_task_check check (task in ('check', 'backup', 'photos', 'retention', 'summary'));

-- Retention ---------------------------------------------------------------------------------------

create function admin.expire() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where created_at < now() - interval '6 months' or read_at < now() - interval '90 days';
  delete from private.activity where day < current_date - 400;
  delete from private.throttles where window_start < now() - interval '7 days';
  delete from admin.auth_events where at < now() - interval '12 months';
  delete from admin.errors where day < current_date - 90;
  delete from admin.emails where created_at < now() - interval '12 months';
  delete from admin.access_codes where created_at < now() - interval '12 months';
  delete from admin.actions where created_at < now() - interval '24 months';
  delete from public.reports where resolved_at < now() - interval '24 months';
  delete from public.feedback where updated_at < now() - interval '24 months' and status in ('resolved', 'declined');
  -- An invitation nobody took up: the draft profile made for it goes, and the account with it.
  delete from auth.users u using public.members m where m.id = u.id and m.status = 'invited' and m.joined_at is null
    and m.invited_at < now() - interval '90 days';
end $$;
-- Memberships that ended 90 days ago: nobody has seen them since, and now the server erases them, files first.
create function admin.departed() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.members where status = 'revoked' and designation <> 'founder' and status_changed_at < now() - interval '90 days' limit 50
$$;

-- A request that has been answered no longer asks for anything: its notification counts as read.
create function private.request_answered() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'connections' then
    update public.notifications set read_at = now()
      where recipient = old.addressee and actor = old.requester and kind = 'connection.request' and read_at is null;
  else
    update public.notifications set read_at = now()
      where recipient = old.member_id and subject_id = old.conversation_id and kind = 'message.request' and read_at is null;
  end if;
  return null;
end $$;
create trigger request_answered after update of status on public.connections
  for each row when (old.status = 'pending' and new.status <> 'pending') execute function private.request_answered();
create trigger request_withdrawn after delete on public.connections
  for each row when (old.status = 'pending') execute function private.request_answered();
create trigger request_answered after update of state on public.conversation_members
  for each row when (old.state = 'request_in' and new.state <> 'request_in') execute function private.request_answered();

-- Totals for monitoring. Nothing about a person.
create function admin.vitals() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'members', (select count(*) from public.members where status = 'active'),
    'joined', (select count(*) from public.members where joined_at > now() - interval '7 days'),
    'reports', (select count(*) from public.reports where status = 'open'),
    'feedback', (select count(*) from public.feedback where status = 'new'),
    'errors', (select coalesce(sum(total), 0) from admin.errors where day >= current_date - 1),
    'refused', (select count(*) from admin.auth_events where kind in ('signin.refused', 'code.refused', 'signin.limited') and at > now() - interval '1 day'),
    'unsent', (select count(*) from admin.emails where state in ('failed', 'bounced') and updated_at > now() - interval '1 day'))
$$;

-- Grants ------------------------------------------------------------------------------------------

revoke all on all functions in schema admin from public, anon, authenticated;
grant execute on all functions in schema admin to circles_web;
revoke execute on function admin.bootstrap_founder(text, text) from circles_web;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
-- These would let a member ask about somebody else, or write past the checks.
revoke execute on function private.notify(uuid, text, text, uuid, uuid, text), private.mutuals(uuid, uuid),
  private.seat(uuid, uuid, uuid), private.request_answered() from authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on public.announcements, public.feedback from anon, authenticated;
grant select (id, title, body, created_at) on public.announcements to authenticated;
grant select (id, kind, body, rating, created_at), insert (kind, body, rating, answers, screenshots, screen, device, browser, version)
  on public.feedback to authenticated;
revoke all on function public.note_activity(text), public.platform_settings(), public.onboarding_reached(text, text),
  public.finish_onboarding(), public.mutual_connections(uuid), public.introductions(int), public.feed(text, timestamptz, int), public.export_my_data(),
  public.find_people(text, text, text, text, text, text, boolean, text, uuid) from public, anon;
grant execute on function public.note_activity(text), public.platform_settings(), public.onboarding_reached(text, text),
  public.finish_onboarding(), public.mutual_connections(uuid), public.introductions(int), public.feed(text, timestamptz, int), public.export_my_data(),
  public.find_people(text, text, text, text, text, text, boolean, text, uuid) to authenticated;

-- Backups: the read-only login sees every table of the platform too. ----------------------------

grant usage on schema public, private, admin to circles_backup;
do $$
declare t record;
begin
  for t in select schemaname as s, tablename as n from pg_tables where schemaname in ('public', 'private', 'admin') loop
    execute format('grant select on %I.%I to circles_backup', t.s, t.n);
    execute format('create policy circles_backup on %I.%I for select to circles_backup using (true)', t.s, t.n);
  end loop;
end $$;
-- Who the accounts belong to, without passwords: after a restore members choose a new one.
create function admin.accounts() returns table (id uuid, email text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, lower(u.email), u.created_at from auth.users u where exists (select 1 from public.members m where m.id = u.id)
    or exists (select 1 from admin.staff s where s.user_id = u.id) or exists (select 1 from intake.admins a where a.user_id = u.id)
$$;
revoke all on function admin.accounts() from public, anon, authenticated;
grant execute on function admin.accounts() to circles_backup;
commit;
