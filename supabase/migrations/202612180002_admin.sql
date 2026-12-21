-- Staff functions for the founder dashboard and private storage for photos.
--
-- The dashboard runs on the server as circles_web. It verifies the person with Supabase Auth, puts
-- their user id in the transaction-local setting circles.actor, and calls these functions. Each
-- one checks admin.staff, and every change writes to admin.actions. None of them reads messages:
-- staff only see a message's text when a member reports it, copied at that moment.
begin;
set local check_function_bodies = off;

create function admin.actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from admin.staff where user_id = nullif(current_setting('circles.actor', true), '')::uuid
$$;

create function admin.require(roles text[] default array['founder', 'admin']) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := admin.actor();
begin
  if me is null or not exists (select 1 from admin.staff where user_id = me and role = any (roles)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return me;
end $$;

create function admin.log(action text, member uuid, kind text, target uuid, note text) returns void
language sql security definer set search_path = '' as $$
  insert into admin.actions (actor, action, target_member, target_kind, target_id, note)
  values (admin.actor(), action, member, coalesce(kind, ''), target, left(coalesce(note, ''), 2000))
$$;

create function admin.whoami() returns text
language sql stable security definer set search_path = '' as $$
  select role from admin.staff where user_id = admin.actor()
$$;

-- Membership --------------------------------------------------------------------------------------

create function admin.members(search text default '', only_status text default '', page int default 0)
returns table (id uuid, number int, full_name text, handle text, email text, status text, designation text,
  invited_at timestamptz, joined_at timestamptz, status_changed_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query
  select m.id, m.number, p.full_name, p.handle, u.email::text, m.status, m.designation, m.invited_at, m.joined_at,
    m.status_changed_at, count(*) over ()
  from public.members m
  join public.profiles p on p.member_id = m.id
  join auth.users u on u.id = m.id
  where (only_status = '' or m.status = only_status)
    and (search = '' or strpos(lower(p.full_name), lower(search)) > 0 or strpos(coalesce(p.handle, ''), lower(ltrim(search, '@'))) > 0
      or strpos(lower(u.email), lower(search)) > 0)
  order by m.number
  limit 50 offset greatest(page, 0) * 50;
end $$;

create function admin.member(member uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return (select jsonb_build_object(
    'member', to_jsonb(m) || jsonb_build_object('email', u.email, 'last_sign_in_at', u.last_sign_in_at),
    'profile', jsonb_build_object('full_name', p.full_name, 'handle', p.handle, 'headline', p.headline,
      'city', p.city, 'country', p.country),
    'codes', coalesce((select jsonb_agg(to_jsonb(c) - 'member_id' - 'code_hash' order by c.created_at desc)
      from admin.access_codes c where c.member_id = m.id), '[]'),
    'history', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'note', a.note,
      'created_at', a.created_at) order by a.created_at desc) from admin.actions a where a.target_member = m.id), '[]'),
    'reports', (select count(*) from public.reports r where r.subject = m.id))
  from public.members m join public.profiles p on p.member_id = m.id join auth.users u on u.id = m.id
  where m.id = member);
end $$;

-- The account made from an application, if there is one: drives the Membership card in the review room.
create function admin.account_for(app uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return (select jsonb_build_object('member', m.id, 'number', m.number, 'status', m.status, 'handle', p.handle,
      'created_at', m.invited_at, 'code', (select jsonb_build_object('created_at', c.created_at, 'expires_at', c.expires_at,
        'used_at', c.used_at, 'revoked_at', c.revoked_at, 'locked', c.attempts >= 5)
        from admin.access_codes c where c.member_id = m.id order by c.created_at desc limit 1))
    from public.members m join public.profiles p on p.member_id = m.id where m.application_id = app);
end $$;

-- Staff check a handle while preparing an account. "available" is the only answer that can be saved.
create function admin.handle_state(candidate text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return private.handle_state(candidate, null);
end $$;

-- Checks that an application may become an account; returns its email and any existing auth user.
-- Called before the server asks Supabase Auth for a user, so nothing is created without approval.
create function admin.creatable(app uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a record; existing uuid;
begin
  perform admin.require();
  select id, email, status into a from intake.applications where id = app;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if a.status <> 'Approved' then raise exception 'Approve the application first' using errcode = '42501'; end if;
  select id into existing from auth.users where lower(email) = lower(a.email);
  if exists (select 1 from public.members m where m.application_id = app or m.id = existing) then
    raise exception 'This application already has an account' using errcode = '23505';
  end if;
  return jsonb_build_object('email', a.email, 'user', existing);
end $$;

-- Creates the member account from an approved application: the handle and the profile details staff
-- chose to carry over, each with its audience. Nothing else from the application is copied. The
-- account opens only when its access code is used.
create function admin.create_member(app uuid, auth_user uuid, handle text, profile jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare a record; m public.members; state text;
begin
  perform admin.require();
  select id, email, status into a from intake.applications where id = app for update;
  if not found or a.status <> 'Approved' then raise exception 'Approve the application first' using errcode = '42501'; end if;
  if (select lower(email) from auth.users where id = auth_user) is distinct from a.email then
    raise exception 'Email mismatch' using errcode = '42501';
  end if;
  if exists (select 1 from public.members x where x.application_id = app or x.id = auth_user) then
    raise exception 'This application already has an account' using errcode = '23505';
  end if;
  state := private.handle_state(handle, null);
  if state <> 'available' then
    raise exception '%', case state when 'taken' then 'That handle is already taken' when 'reserved' then 'That handle is reserved'
      else 'That handle isn''t valid' end using errcode = '22023';
  end if;
  if length(btrim(coalesce(profile ->> 'full_name', ''))) = 0 then raise exception 'Add a name' using errcode = '22023'; end if;
  insert into public.members (id, application_id) values (auth_user, app) returning * into m;
  insert into public.profiles (member_id, handle, full_name, preferred_name, headline, company, industry, city, country,
      bio, currently, interests, links, visibility, show_currently, show_interests, show_links)
    values (auth_user, handle, profile ->> 'full_name', coalesce(profile ->> 'preferred_name', ''),
      coalesce(profile ->> 'headline', ''), coalesce(profile ->> 'company', ''), coalesce(profile ->> 'industry', ''),
      coalesce(profile ->> 'city', ''), coalesce(profile ->> 'country', ''), coalesce(profile ->> 'bio', ''),
      coalesce(profile ->> 'currently', ''),
      array(select jsonb_array_elements_text(coalesce(profile -> 'interests', '[]'))), coalesce(profile -> 'links', '[]'),
      coalesce(profile ->> 'visibility', 'members'), coalesce(profile ->> 'show_currently', 'connections'),
      coalesce(profile ->> 'show_interests', 'members'), coalesce(profile ->> 'show_links', 'connections'));
  insert into public.member_settings (member_id) values (auth_user);
  perform admin.log('member.created', auth_user, 'application', app, '');
  return m.number;
end $$;

-- A new access code replaces the one before it. For an account that hasn't been opened yet, or an
-- active member who can't get in (staff then pass the code on personally, instead of an email).
create function admin.issue_code(member uuid, code_hash text, expires timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := admin.require(); m public.members; closes timestamptz := least(expires, now() + interval '7 days');
begin
  select * into m from public.members where id = member for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if m.status not in ('invited', 'active') then raise exception 'This membership is %', m.status using errcode = '22023'; end if;
  if m.designation = 'founder' and m.id <> me then raise exception 'Only the founder can do that' using errcode = '42501'; end if;
  update admin.access_codes c set revoked_at = now() where c.member_id = member and c.used_at is null and c.revoked_at is null;
  insert into admin.access_codes (member_id, code_hash, created_by, expires_at) values (member, code_hash, me, closes);
  perform admin.log('code.issued', member, 'member', member, case m.status when 'active' then 'Recovery' else 'First sign-in' end);
  return jsonb_build_object('expires_at', closes);
end $$;

create function admin.member_email(member uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return (select lower(u.email) from auth.users u join public.members m on m.id = u.id where m.id = member);
end $$;

create function admin.revoke_code(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require();
  update admin.access_codes c set revoked_at = now() where c.member_id = member and c.used_at is null and c.revoked_at is null;
  if not found then raise exception 'No open code' using errcode = 'P0002'; end if;
  perform admin.log('code.withdrawn', member, 'member', member, '');
end $$;

-- Signing in with a code, before anyone is authenticated: the server calls these with the keyed hash.
-- A wrong code counts against the open one, which locks after five; the answer never says why.
create function admin.check_code(address text, hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c admin.access_codes;
begin
  select ac.* into c from admin.access_codes ac
    join public.members m on m.id = ac.member_id and m.status in ('invited', 'active')
    join auth.users u on u.id = m.id
    where lower(u.email) = lower(btrim(address)) and ac.used_at is null and ac.revoked_at is null
    for update of ac;
  if not found or c.expires_at <= now() or c.attempts >= 5 then return null; end if;
  if c.code_hash <> hash then
    update admin.access_codes set attempts = attempts + 1 where id = c.id;
    return null;
  end if;
  return c.member_id;
end $$;

-- Uses the code up. The server sets the member's own password in the same transaction, so a code is
-- never spent without a credential to show for it. First use opens the account.
create function admin.redeem_code(address text, hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare who uuid := admin.check_code(address, hash); was text;
begin
  if who is null then return null; end if;
  update admin.access_codes c set used_at = now() where c.member_id = who and c.used_at is null and c.revoked_at is null;
  select status into was from public.members where id = who for update;
  if was = 'invited' then
    update public.members set status = 'active', joined_at = now(), status_changed_at = now() where id = who;
    perform private.notify(who, 'membership', 'membership.welcome', null, who, '/app/account');
  end if;
  insert into admin.actions (actor, action, target_member, target_kind, target_id, note)
    values (who, 'code.used', who, 'member', who, case was when 'active' then 'Recovery' else 'First sign-in' end);
  return who;
end $$;

-- suspend: active -> suspended; reinstate: suspended -> active; revoke: anything -> revoked.
create function admin.set_status(member uuid, change text, note text) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.members; target text;
begin
  perform admin.require();
  select * into m from public.members where id = member for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if m.designation = 'founder' then raise exception 'The founder''s membership can''t be changed here' using errcode = '42501'; end if;
  if length(btrim(coalesce(note, ''))) = 0 then raise exception 'Add a note' using errcode = '22023'; end if;
  target := case
    when change = 'suspend' and m.status = 'active' then 'suspended'
    when change = 'reinstate' and m.status = 'suspended' then 'active'
    when change = 'revoke' and m.status <> 'revoked' then 'revoked' end;
  if target is null then raise exception 'Not possible from %', m.status using errcode = '22023'; end if;
  update public.members set status = target, status_changed_at = now() where id = member;
  if target = 'revoked' then
    update admin.access_codes c set revoked_at = now() where c.member_id = member and c.revoked_at is null and c.used_at is null;
  end if;
  perform admin.log('member.' || change, member, 'member', member, note);
  return target;
end $$;

-- Moderation --------------------------------------------------------------------------------------

create function admin.reports(only_status text default 'open') returns table (id uuid, kind text, reason text,
  note text, excerpt text, status text, created_at timestamptz, resolved_at timestamptz, resolution text,
  target_id uuid, reporter_name text, reporter_handle text, subject uuid, subject_name text, subject_handle text,
  subject_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require(array['founder', 'admin', 'moderator']);
  return query
  select r.id, r.kind, r.reason, r.note, r.excerpt, r.status, r.created_at, r.resolved_at, r.resolution, r.target_id,
    rp.full_name, rp.handle, r.subject, sp.full_name, sp.handle, sm.status
  from public.reports r
  left join public.profiles rp on rp.member_id = r.reporter
  left join public.profiles sp on sp.member_id = r.subject
  left join public.members sm on sm.id = r.subject
  where only_status = '' or r.status = only_status
  order by r.created_at desc limit 200;
end $$;

create function admin.resolve_report(report uuid, outcome text, resolution text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := admin.require(array['founder', 'admin', 'moderator']); subject uuid;
begin
  if outcome not in ('reviewing', 'actioned', 'dismissed') then raise exception 'Unknown outcome' using errcode = '22023'; end if;
  update public.reports set status = outcome, resolution = left(coalesce(admin.resolve_report.resolution, ''), 1000),
    resolved_at = case when outcome = 'reviewing' then null else now() end,
    resolved_by = case when outcome = 'reviewing' then null else me end
    where id = report returning reports.subject into subject;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  perform admin.log('report.' || outcome, subject, 'report', report, resolution);
end $$;

-- Removes reported content. Only content that a member has reported can be removed here.
create function admin.remove_content(report uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  perform admin.require(array['founder', 'admin', 'moderator']);
  select * into r from public.reports where id = report;
  if not found or r.target_id is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  case r.kind
    when 'post' then delete from public.posts where id = r.target_id;
    when 'comment' then delete from public.comments where id = r.target_id;
    when 'message' then update public.messages set body = '', deleted_at = now() where id = r.target_id and deleted_at is null;
    when 'gathering' then update public.gatherings set status = 'cancelled', cancelled_at = now(),
      cancel_note = 'Removed by Circles' where id = r.target_id and status <> 'cancelled';
    else raise exception 'Nothing to remove for a member report' using errcode = '22023';
  end case;
  update public.reports set status = 'actioned', resolved_at = now(), resolved_by = admin.actor(),
    resolution = left(coalesce(note, ''), 1000) where target_id = r.target_id and status in ('open', 'reviewing');
  perform admin.log('content.removed', r.subject, r.kind, r.target_id, note);
end $$;

-- Gatherings (titles, hosts, times and numbers; never the private place) --------------------------

create function admin.gatherings(upcoming boolean default true) returns table (id uuid, title text, category text,
  visibility text, status text, starts_at timestamptz, ends_at timestamptz, capacity int, area text, host uuid,
  host_name text, host_handle text, attending bigint, requested bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require(array['founder', 'admin', 'moderator']);
  return query
  select g.id, g.title, g.category, g.visibility, g.status, g.starts_at, g.ends_at, g.capacity, g.area, g.host,
    p.full_name, p.handle,
    (select count(*) from public.gathering_guests gg where gg.gathering_id = g.id and gg.state = 'attending'),
    (select count(*) from public.gathering_guests gg where gg.gathering_id = g.id and gg.state = 'requested')
  from public.gatherings g join public.profiles p on p.member_id = g.host
  where g.status <> 'draft' and (not upcoming or g.ends_at > now())
  order by g.starts_at limit 200;
end $$;

create function admin.cancel_gathering(gathering uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare host uuid;
begin
  perform admin.require(array['founder', 'admin', 'moderator']);
  if length(btrim(coalesce(note, ''))) = 0 then raise exception 'Add a note' using errcode = '22023'; end if;
  update public.gatherings g set status = 'cancelled', cancelled_at = now(), cancel_note = left(note, 500)
    where g.id = gathering and g.status <> 'cancelled' returning g.host into host;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  perform admin.log('gathering.cancelled', host, 'gathering', gathering, note);
end $$;

-- Concierge ---------------------------------------------------------------------------------------

create function admin.concierge(only_status text default '') returns table (id uuid, category text, title text,
  city text, preferred_date date, status text, created_at timestamptz, updated_at timestamptz, member uuid,
  member_name text, member_handle text, member_number int, last_from_member boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require(array['founder', 'admin', 'concierge']);
  return query
  select r.id, r.category, r.title, r.city, r.preferred_date, r.status, r.created_at, r.updated_at, r.member_id,
    p.full_name, p.handle, m.number,
    (select cm.from_member from public.concierge_messages cm where cm.request_id = r.id order by cm.created_at desc limit 1)
  from public.concierge_requests r
  join public.members m on m.id = r.member_id join public.profiles p on p.member_id = r.member_id
  where only_status = '' or r.status = only_status
  order by case r.status when 'submitted' then 0 when 'under_review' then 1 when 'awaiting_member' then 2 else 3 end,
    r.updated_at desc
  limit 200;
end $$;

create function admin.concierge_request(request uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require(array['founder', 'admin', 'concierge']);
  return (select jsonb_build_object(
    'request', to_jsonb(r),
    'member', jsonb_build_object('full_name', p.full_name, 'handle', p.handle, 'number', m.number, 'city', p.city),
    'messages', coalesce((select jsonb_agg(to_jsonb(cm) order by cm.created_at) from public.concierge_messages cm
      where cm.request_id = r.id), '[]'),
    'proposals', coalesce((select jsonb_agg(to_jsonb(cp) order by cp.created_at) from public.concierge_proposals cp
      where cp.request_id = r.id), '[]'),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('body', n.body, 'created_at', n.created_at,
      'author', coalesce((select ap.full_name from public.profiles ap where ap.member_id = n.author), 'Staff'))
      order by n.created_at) from admin.concierge_notes n where n.request_id = r.id), '[]'))
  from public.concierge_requests r join public.members m on m.id = r.member_id
  join public.profiles p on p.member_id = r.member_id where r.id = request);
end $$;

create function admin.concierge_reply(request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid;
begin
  perform admin.require(array['founder', 'admin', 'concierge']);
  select r.member_id into member from public.concierge_requests r where r.id = request and r.status not in ('completed', 'cancelled');
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  insert into public.concierge_messages (request_id, from_member, body) values (request, false, btrim(body));
  update public.concierge_requests set status = case when status = 'submitted' then 'under_review' else status end
    where id = request;
  perform private.notify(member, 'concierge', 'concierge.message', null, request, '/app/concierge/' || request);
  perform admin.log('concierge.replied', member, 'concierge', request, '');
end $$;

create function admin.concierge_set_status(request uuid, new_status text, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid;
begin
  perform admin.require(array['founder', 'admin', 'concierge']);
  if new_status not in ('submitted', 'under_review', 'awaiting_member', 'confirmed', 'completed', 'cancelled') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  update public.concierge_requests r set status = new_status where r.id = request and r.status <> new_status
    returning r.member_id into member;
  if not found then return; end if;
  perform private.notify(member, 'concierge', 'concierge.status', null, request, '/app/concierge/' || request);
  perform admin.log('concierge.' || new_status, member, 'concierge', request, note);
end $$;

create function admin.concierge_propose(request uuid, title text, details text, starts timestamptz, ends timestamptz,
  location text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare member uuid; pid uuid;
begin
  perform admin.require(array['founder', 'admin', 'concierge']);
  select r.member_id into member from public.concierge_requests r where r.id = request and r.status not in ('completed', 'cancelled');
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  insert into public.concierge_proposals (request_id, title, details, starts_at, ends_at, location)
    values (request, btrim(title), coalesce(details, ''), starts, ends, coalesce(location, '')) returning id into pid;
  update public.concierge_requests set status = 'awaiting_member' where id = request;
  perform private.notify(member, 'concierge', 'concierge.proposal', null, request, '/app/concierge/' || request);
  perform admin.log('concierge.proposed', member, 'concierge', request, title);
  return pid;
end $$;

create function admin.concierge_withdraw(proposal uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require(array['founder', 'admin', 'concierge']);
  update public.concierge_proposals set status = 'withdrawn' where id = proposal and status = 'proposed';
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  perform admin.log('concierge.withdrawn', null, 'proposal', proposal, '');
end $$;

create function admin.concierge_note(request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := admin.require(array['founder', 'admin', 'concierge']);
begin
  insert into admin.concierge_notes (request_id, author, body) values (request, me, btrim(body));
end $$;

-- Aggregate figures only: no names, no content. ------------------------------------------------

create function admin.overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require(array['founder', 'admin', 'moderator', 'concierge']);
  return jsonb_build_object(
    'members', (select coalesce(jsonb_object_agg(status, n), '{}') from
      (select status, count(*) n from public.members group by status) s),
    'joined_by_week', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'count', n) order by w), '[]') from
      (select date_trunc('week', joined_at)::date w, count(*) n from public.members
        where joined_at > now() - interval '8 weeks' group by 1) s),
    'open_codes', (select count(*) from admin.access_codes where used_at is null and revoked_at is null
      and attempts < 5 and expires_at > now()),
    'open_reports', (select count(*) from public.reports where status in ('open', 'reviewing')),
    'concierge', (select coalesce(jsonb_object_agg(status, n), '{}') from
      (select status, count(*) n from public.concierge_requests group by status) s),
    'upcoming_gatherings', (select count(*) from public.gatherings where status = 'published' and ends_at > now()),
    'posts_7d', (select count(*) from public.posts where created_at > now() - interval '7 days'),
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'connections', (select count(*) from public.connections where status = 'accepted'));
end $$;

create function admin.history(page int default 0) returns table (action text, note text, created_at timestamptz,
  actor_name text, target_name text, target_kind text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return query
  select a.action, a.note, a.created_at, coalesce(ap.full_name, 'Staff'), tp.full_name, a.target_kind
  from admin.actions a
  left join public.profiles ap on ap.member_id = a.actor
  left join public.profiles tp on tp.member_id = a.target_member
  order by a.created_at desc limit 100 offset greatest(page, 0) * 100;
end $$;

-- Founder bootstrap: run once as the database owner in the SQL editor. Never granted to the app.
-- The founder's account is active straight away, as membership 000001 with the reserved handle.
create function admin.bootstrap_founder(founder_email text, founder_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid; reserved text;
begin
  select id into uid from auth.users where lower(email) = lower(btrim(founder_email));
  if not found then raise exception 'Create the founder''s auth user first'; end if;
  if length(btrim(coalesce(founder_name, ''))) = 0 then raise exception 'Add the founder''s name'; end if;
  select r.handle into strict reserved from admin.reserved_handles r where r.member_number = 1;
  insert into admin.staff (user_id, role, note) values (uid, 'founder', 'bootstrap')
    on conflict (user_id) do update set role = 'founder';
  insert into intake.admins (user_id) values (uid) on conflict do nothing;
  insert into public.members (id, number, status, designation, joined_at) values (uid, 1, 'active', 'founder', now())
    on conflict (id) do update set number = 1, designation = 'founder', status = 'active',
      joined_at = coalesce(public.members.joined_at, now());
  insert into public.profiles (member_id, full_name, handle) values (uid, btrim(founder_name), reserved)
    on conflict (member_id) do update set handle = coalesce(public.profiles.handle, reserved),
      full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name);
  insert into public.member_settings (member_id) values (uid) on conflict do nothing;
  return '@' || (select p.handle from public.profiles p where p.member_id = uid);
end $$;

revoke all on all functions in schema admin from public, anon, authenticated;
grant execute on all functions in schema admin to circles_web;
revoke execute on function admin.bootstrap_founder(text, text) from circles_web;

-- Photos -----------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/webp', 'image/png']),
  ('media', 'media', false, 8388608, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy "circles: read avatars" on storage.objects for select to authenticated using (
  bucket_id = 'avatars' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_active())));
-- A post's photo is readable by whoever can read the post (the posts policy applies in the subquery).
create policy "circles: read post photos" on storage.objects for select to authenticated using (
  bucket_id = 'media' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.posts p where p.media_path = name)));
create policy "circles: upload own photos" on storage.objects for insert to authenticated with check (
  bucket_id in ('avatars', 'media') and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[a-z0-9-]{8,64}[.](jpg|webp|png)$'
  and (select private.is_active()));
create policy "circles: delete own photos" on storage.objects for delete to authenticated using (
  bucket_id in ('avatars', 'media') and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
