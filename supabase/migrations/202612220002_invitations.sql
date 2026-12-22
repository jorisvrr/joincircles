-- Personal invitation links.
--
-- An invitation is a link with a long random token, made in the review room and sent by email or by
-- hand (Instagram, WhatsApp, Messages). The database keeps only a keyed hash of the token; the key is
-- on the server, so neither this table nor a backup can be turned back into a working link.
--
-- Opening the link changes nothing: link previews, messaging apps and mail scanners open it too. The
-- person accepts by confirming an email address with a six-digit code sent to it and choosing a
-- password. That happens in one transaction that locks the invitation, so it can only ever be redeemed
-- once. An invitation made for an address (an approved applicant, or someone named in the review room)
-- can be redeemed only by that address; one made without an address goes to the first person who
-- confirms one. Whoever redeems it is an ordinary member: no role, no verification, no staff access.
--
-- Accounts invited with a code (admin.access_codes) keep working until their code runs out.
begin;

create table admin.invitations (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  name text not null default '' check (length(name) <= 120),
  email text check (email is null or (email = lower(btrim(email)) and length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+$')),
  application_id uuid,
  cohort text not null default '' check (length(cohort) <= 40),
  delivery text not null check (delivery in ('email', 'link')),
  -- A first draft of the profile (from the application, or the name given). Emptied once it is used.
  draft jsonb not null default '{}' check (jsonb_typeof(draft) = 'object'),
  email_state text check (email_state in ('sending', 'sent', 'failed', 'delayed', 'delivered', 'bounced', 'complained')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  -- When the current link was made: a new link replaces the one before it.
  link_made_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  redeemed_at timestamptz,
  -- The member it became. Erasing that member erases this record too.
  redeemed_by uuid unique references public.members on delete cascade,
  check ((redeemed_at is null) = (redeemed_by is null)),
  check (redeemed_at is null or revoked_at is null),
  check (delivery = 'link' or email is not null)
);
-- One open invitation per person: per address, and per application.
create unique index invitations_open_email on admin.invitations (email)
  where email is not null and redeemed_at is null and revoked_at is null;
create unique index invitations_open_application on admin.invitations (application_id)
  where application_id is not null and redeemed_at is null and revoked_at is null;
create index on admin.invitations (created_at desc);

-- A code sent to an address to confirm it, one per invitation and address. Short-lived and not backed up.
create table admin.invitation_claims (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references admin.invitations on delete cascade,
  email text not null check (email = lower(btrim(email)) and length(email) <= 254),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  attempts int not null default 0,
  -- Codes sent to this address for this invitation since first_sent_at.
  sent int not null default 1,
  first_sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (invitation_id, email)
);

alter table admin.invitations enable row level security;
alter table admin.invitation_claims enable row level security;
revoke all on admin.invitations, admin.invitation_claims from public, anon, authenticated;

-- The backup holds invitations (lib/backup-tables.mjs); claims are worth nothing after a restore.
grant select on admin.invitations to circles_backup;
create policy circles_backup on admin.invitations for select to circles_backup using (true);

-- The security record also notes invitations accepted, and codes or links refused.
alter table admin.auth_events drop constraint auth_events_kind_check,
  add constraint auth_events_kind_check check (kind in ('signin', 'signin.refused', 'signin.limited', 'code.refused', 'code.used',
    'password.requested', 'password.changed', 'signout.everywhere', 'data.exported', 'account.deleted',
    'invitation.accepted', 'invitation.refused'));

-- Helpers -----------------------------------------------------------------------------------------

create function admin.invitation_state(i admin.invitations) returns text
language sql stable set search_path = '' as $$
  select case when i.redeemed_at is not null then 'redeemed' when i.revoked_at is not null then 'revoked'
    when i.expires_at <= now() then 'expired' else 'pending' end
$$;

-- Why an address can't take up an invitation, or null. Accepting sets a password, so never for an
-- account that opens the review room; and an existing member is never invited twice.
create function admin.invitation_blocked(address text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare existing uuid; state text;
begin
  select id into existing from auth.users where lower(email) = lower(btrim(address));
  if existing is null then return null; end if;
  if exists (select 1 from intake.admins where user_id = existing) or exists (select 1 from admin.staff where user_id = existing) then
    return 'team';
  end if;
  select status into state from public.members where id = existing;
  return state;
end $$;

create function admin.invitation_days(days int) returns interval
language plpgsql stable security definer set search_path = '' as $$
declare n int := coalesce(days, (select (value #>> '{}')::int from private.settings where key = 'invitation_days'), 7);
begin
  if n not between 1 and 30 then raise exception 'Choose between 1 and 30 days' using errcode = '22023'; end if;
  return make_interval(days => n);
end $$;

-- In the review room -------------------------------------------------------------------------------

-- A new invitation. For an application, its address and name are used; the server passes the draft
-- profile it made from the answers a profile can start from (admin.creatable).
create function admin.make_invitation(hash text, app uuid, person text, address text, team text, how text, days int, profile jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := admin.require(); a record; addr text := nullif(lower(btrim(coalesce(address, ''))), '');
  who text := btrim(coalesce(person, '')); blocked text; made admin.invitations;
begin
  if how not in ('email', 'link') then raise exception 'Unknown delivery' using errcode = '22023'; end if;
  if app is not null then
    select id, email, "fullName" as full_name, status into a from intake.applications where id = app;
    if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
    if a.status <> 'Approved' then raise exception 'Approve the application first' using errcode = '42501'; end if;
    if exists (select 1 from public.members m where m.application_id = app) then
      raise exception 'This application already has an account' using errcode = '23505';
    end if;
    addr := lower(btrim(a.email));
    who := a.full_name;
  end if;
  if how = 'email' and addr is null then raise exception 'Add the email address to send it to' using errcode = '22023'; end if;
  if addr is not null then
    blocked := admin.invitation_blocked(addr);
    if blocked is not null then
      raise exception '%', case blocked when 'team' then 'This address already belongs to someone on the team'
        when 'active' then 'This person is already a member' when 'suspended' then 'This person''s membership is suspended'
        when 'revoked' then 'This person''s membership has ended' else 'This person already has an invitation' end
        using errcode = '23505';
    end if;
  end if;
  -- An earlier invitation for the same person that ran out makes way for this one.
  update admin.invitations i set revoked_at = now()
    where i.redeemed_at is null and i.revoked_at is null and i.expires_at <= now()
      and ((addr is not null and i.email = addr) or (app is not null and i.application_id = app));
  if exists (select 1 from admin.invitations i where i.redeemed_at is null and i.revoked_at is null
      and ((addr is not null and i.email = addr) or (app is not null and i.application_id = app))) then
    raise exception 'This person already has an open invitation. Make a new link for it under Invitations' using errcode = '23505';
  end if;
  insert into admin.invitations (token_hash, name, email, application_id, cohort, delivery, draft, created_by, expires_at)
    values (hash, left(who, 120), addr, app, btrim(coalesce(team, '')), how, coalesce(profile, '{}'), me, now() + admin.invitation_days(days))
    returning * into made;
  perform admin.log('invitation.created', null, 'invitation', made.id, how);
  return jsonb_build_object('id', made.id, 'name', made.name, 'email', made.email, 'expires_at', made.expires_at,
    'early', private.enabled('beta'));
end $$;

-- A new link for an invitation that hasn't been used. The one before it stops working at once.
create function admin.renew_invitation(invitation uuid, hash text, days int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i admin.invitations;
begin
  perform admin.require();
  select * into i from admin.invitations where id = invitation for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  if i.redeemed_at is not null then raise exception 'This invitation has already been used' using errcode = '22023'; end if;
  if i.email is not null and admin.invitation_blocked(i.email) is not null then
    raise exception 'This address already has an account now' using errcode = '23505';
  end if;
  begin
    update admin.invitations set token_hash = hash, revoked_at = null, link_made_at = now(), email_state = null,
      expires_at = now() + admin.invitation_days(days) where id = invitation returning * into i;
  exception when unique_violation then
    raise exception 'This person has another open invitation' using errcode = '23505';
  end;
  delete from admin.invitation_claims where invitation_id = invitation;
  perform admin.log('invitation.renewed', null, 'invitation', invitation, '');
  return jsonb_build_object('id', i.id, 'name', i.name, 'email', i.email, 'expires_at', i.expires_at, 'early', private.enabled('beta'));
end $$;

create function admin.revoke_invitation(invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require();
  update admin.invitations set revoked_at = now() where id = invitation and redeemed_at is null and revoked_at is null;
  if not found then raise exception 'This invitation is no longer open' using errcode = '22023'; end if;
  delete from admin.invitation_claims where invitation_id = invitation;
  perform admin.log('invitation.revoked', null, 'invitation', invitation, '');
end $$;

-- Whether the invitation email went out. Sending it again by email makes it an emailed invitation.
create function admin.invitation_sent(invitation uuid, ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform admin.require();
  update admin.invitations set email_state = case when ok then 'sent' else 'failed' end, delivery = 'email'
    where id = invitation and email is not null and redeemed_at is null;
end $$;

-- What the email provider reports later. A late report never undoes a final one.
create function admin.invitation_email_event(invitation uuid, report text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if report not in ('failed', 'delayed', 'delivered', 'bounced', 'complained') then raise exception 'Unknown report'; end if;
  update admin.invitations set email_state = report where id = invitation and email_state is not null and case report
    when 'delayed' then email_state in ('sending', 'sent') when 'failed' then email_state in ('sending', 'sent', 'delayed')
    when 'delivered' then email_state in ('sending', 'sent', 'delayed', 'failed')
    when 'bounced' then email_state not in ('bounced', 'complained') else email_state <> 'complained' end;
end $$;

-- The invitation behind an approved application, for its page in the review room.
create function admin.invitation_for(app uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return (select jsonb_build_object('id', i.id, 'state', admin.invitation_state(i), 'delivery', i.delivery, 'email_state', i.email_state,
      'created_at', i.created_at, 'link_made_at', i.link_made_at, 'expires_at', i.expires_at, 'revoked_at', i.revoked_at,
      'redeemed_at', i.redeemed_at, 'email', i.email)
    from admin.invitations i where i.application_id = app order by i.created_at desc limit 1);
end $$;

-- Everyone invited, and approved applicants who could be. Now with the invitation links.
create or replace function admin.invitations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform admin.require();
  return jsonb_build_object(
    'links', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select i.id, i.name, i.email, i.cohort, i.delivery, i.email_state, i.created_at, i.link_made_at, i.expires_at,
        i.revoked_at, i.redeemed_at, admin.invitation_state(i) as state, i.application_id is not null as applied,
        i.redeemed_by, rp.full_name as member_name, rp.handle as member_handle,
        coalesce(nullif(cp.full_name, ''), (select lower(u.email) from auth.users u where u.id = i.created_by)) as created_by
      from admin.invitations i
      left join public.profiles rp on rp.member_id = i.redeemed_by
      left join public.profiles cp on cp.member_id = i.created_by
      order by i.created_at desc limit 200) x), '[]'),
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
        and not exists (select 1 from admin.invitations i where i.application_id = a.id and i.redeemed_at is null
          and i.revoked_at is null and i.expires_at > now())
      limit 200) x), '[]'),
    'cohorts', coalesce((select jsonb_agg(distinct c) from (
      select m.cohort as c from public.members m where m.cohort <> ''
      union select i.cohort from admin.invitations i where i.cohort <> '') g), '[]'),
    'days', (select (value #>> '{}')::int from private.settings where key = 'invitation_days'));
end $$;

-- For the person invited, before anyone is signed in -----------------------------------------------
-- The server calls these with the keyed hash of the token from the link and of the code it sent.

-- What the link's page shows. Reading it changes nothing.
create function admin.invitation_view(hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare i admin.invitations;
begin
  select * into i from admin.invitations where token_hash = hash;
  if not found then return null; end if;
  return jsonb_build_object(
    'state', case when admin.invitation_state(i) = 'pending' and (not private.enabled('invitations') or private.enabled('maintenance'))
      then 'closed' else admin.invitation_state(i) end,
    'first_name', coalesce(nullif(i.draft ->> 'first_name', ''), split_part(i.name, ' ', 1)),
    'email', i.email, 'expires_at', i.expires_at);
end $$;

-- Sends nothing itself: records a new code for this address, which the server then emails. At most
-- five codes a day for one address, and ten addresses a day for one invitation.
create function admin.invitation_code(hash text, address text, proof text) returns text
language plpgsql security definer set search_path = '' as $$
declare i admin.invitations; c admin.invitation_claims; addr text := lower(btrim(address)); blocked text;
begin
  select * into i from admin.invitations where token_hash = hash for update;
  if not found then return 'invalid'; end if;
  if admin.invitation_state(i) <> 'pending' then return admin.invitation_state(i); end if;
  if not private.enabled('invitations') or private.enabled('maintenance') then return 'closed'; end if;
  if i.email is not null and i.email <> addr then return 'mismatch'; end if;
  blocked := admin.invitation_blocked(addr);
  if blocked = 'team' then return 'team'; end if;
  if blocked is not null then return 'member'; end if;
  select * into c from admin.invitation_claims where invitation_id = i.id and email = addr;
  if found and c.first_sent_at > now() - interval '1 day' and c.sent >= 5 then return 'busy'; end if;
  if not found and (select count(*) from admin.invitation_claims x where x.invitation_id = i.id
      and x.first_sent_at > now() - interval '1 day') >= 10 then
    return 'busy';
  end if;
  insert into admin.invitation_claims as x (invitation_id, email, code_hash, expires_at)
    values (i.id, addr, proof, now() + interval '15 minutes')
  on conflict (invitation_id, email) do update set code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at,
    sent = case when x.first_sent_at > now() - interval '1 day' then x.sent + 1 else 1 end,
    first_sent_at = case when x.first_sent_at > now() - interval '1 day' then x.first_sent_at else now() end;
  return 'ok';
end $$;

-- Checks the code for an address, and locks the invitation until the transaction ends. A wrong code
-- counts against it; five wrong ones and a new code is needed. With 'ok' comes the account the
-- address already has without being a member, if any (to receive the new password).
create function admin.invitation_verify(hash text, address text, proof text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i admin.invitations; c admin.invitation_claims; addr text := lower(btrim(address)); blocked text;
begin
  select * into i from admin.invitations where token_hash = hash for update;
  if not found then return jsonb_build_object('state', 'invalid'); end if;
  if admin.invitation_state(i) <> 'pending' then return jsonb_build_object('state', admin.invitation_state(i)); end if;
  if not private.enabled('invitations') or private.enabled('maintenance') then return jsonb_build_object('state', 'closed'); end if;
  if i.email is not null and i.email <> addr then return jsonb_build_object('state', 'mismatch'); end if;
  select * into c from admin.invitation_claims where invitation_id = i.id and email = addr for update;
  if not found then return jsonb_build_object('state', 'nocode'); end if;
  if c.attempts >= 5 then return jsonb_build_object('state', 'locked'); end if;
  if c.expires_at <= now() then return jsonb_build_object('state', 'stale'); end if;
  if c.code_hash <> proof then
    update admin.invitation_claims set attempts = attempts + 1 where id = c.id;
    return jsonb_build_object('state', case when c.attempts + 1 >= 5 then 'locked' else 'wrong' end);
  end if;
  blocked := admin.invitation_blocked(addr);
  if blocked = 'team' then return jsonb_build_object('state', 'team'); end if;
  if blocked is not null then return jsonb_build_object('state', 'member'); end if;
  return jsonb_build_object('state', 'ok', 'user', (select id from auth.users where lower(email) = addr));
end $$;

-- Redeems the invitation for the account the server has just made or updated for this address, in
-- the same transaction as invitation_verify. The new member starts setting up their profile straight
-- away: no further approval, and nothing beyond a member's rights.
create function admin.invitation_redeem(hash text, address text, proof text, auth_user uuid, notice text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare checked jsonb := admin.invitation_verify(hash, address, proof); i admin.invitations; d jsonb;
begin
  if checked ->> 'state' <> 'ok' then raise exception 'This invitation can''t be redeemed' using errcode = '22023'; end if;
  if (select lower(email) from auth.users where id = auth_user) is distinct from lower(btrim(address)) then
    raise exception 'Email mismatch' using errcode = '42501';
  end if;
  select * into i from admin.invitations where token_hash = hash;
  if i.application_id is not null and exists (select 1 from public.members m where m.application_id = i.application_id) then
    raise exception 'This application already has an account' using errcode = '23505';
  end if;
  d := i.draft;
  insert into public.members (id, application_id, cohort, status, invited_at, status_changed_at, notice_version, notice_at)
    values (auth_user, i.application_id, i.cohort, 'onboarding', i.created_at, now(), notice, case when notice is not null then now() end);
  insert into public.profiles (member_id, first_name, last_name, headline, company, industry, city, region, country,
      country_code, bio, currently, interests, communities, links)
    values (auth_user, coalesce(d ->> 'first_name', ''), coalesce(d ->> 'last_name', ''),
      coalesce(d ->> 'headline', ''), coalesce(d ->> 'company', ''), coalesce(d ->> 'industry', ''),
      coalesce(d ->> 'city', ''), coalesce(d ->> 'region', ''), coalesce(d ->> 'country', ''),
      coalesce(d ->> 'country_code', ''), coalesce(d ->> 'bio', ''), coalesce(d ->> 'currently', ''),
      array(select jsonb_array_elements_text(coalesce(d -> 'interests', '[]'))),
      array(select jsonb_array_elements_text(coalesce(d -> 'communities', '[]'))), coalesce(d -> 'links', '[]'));
  insert into public.member_settings (member_id) values (auth_user);
  insert into private.onboarding (member_id, step) values (auth_user, 'started') on conflict do nothing;
  update admin.invitations set redeemed_at = now(), redeemed_by = auth_user, draft = '{}' where id = i.id;
  delete from admin.invitation_claims where invitation_id = i.id;
  insert into admin.actions (actor, action, target_member, target_kind, target_id)
    values (auth_user, 'invitation.redeemed', auth_user, 'invitation', i.id);
  return auth_user;
end $$;

-- Retention: everything before, and now invitations. One nobody used goes 90 days after it closed;
-- one that was used is kept as long as the staff actions (24 months). Codes go within a day.
create or replace function admin.expire() returns void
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
  delete from admin.invitation_claims where expires_at < now() - interval '1 day';
  delete from admin.invitations where redeemed_at is null and coalesce(revoked_at, expires_at) < now() - interval '90 days';
  delete from admin.invitations where redeemed_at < now() - interval '24 months';
end $$;

revoke all on function admin.invitation_state(admin.invitations), admin.invitation_blocked(text), admin.invitation_days(int),
  admin.make_invitation(text, uuid, text, text, text, text, int, jsonb), admin.renew_invitation(uuid, text, int),
  admin.revoke_invitation(uuid), admin.invitation_sent(uuid, boolean), admin.invitation_email_event(uuid, text),
  admin.invitation_for(uuid), admin.invitations(), admin.invitation_view(text), admin.invitation_code(text, text, text),
  admin.invitation_verify(text, text, text), admin.invitation_redeem(text, text, text, uuid, text), admin.expire()
  from public, anon, authenticated;
grant execute on function admin.make_invitation(text, uuid, text, text, text, text, int, jsonb), admin.renew_invitation(uuid, text, int),
  admin.revoke_invitation(uuid), admin.invitation_sent(uuid, boolean), admin.invitation_email_event(uuid, text),
  admin.invitation_for(uuid), admin.invitations(), admin.invitation_view(text), admin.invitation_code(text, text, text),
  admin.invitation_verify(text, text, text), admin.invitation_redeem(text, text, text, uuid, text), admin.expire()
  to circles_web;

commit;
