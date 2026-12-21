-- Acceptance emails, delivery reports, backups, automatic deletion after 12 months, and monitoring. Adds to what is there: the website
-- version from before this file keeps working once it has run.
begin;

-- The privacy notice now says that deletion is automatic and where encrypted backups are kept.
alter table intake.applications drop constraint applications_notice_version_check;
alter table intake.applications add constraint applications_notice_version_check
 check(notice_version in ('2026-12-17','2026-12-21','2026-12-22'));

-- An approved applicant gets one more email. It needs a saved approval, whatever asks for it.
alter table intake.emails drop constraint emails_kind_check;
alter table intake.emails add constraint emails_kind_check check(kind in ('confirmation','notification','acceptance'));
alter table intake.emails add column round int not null default 1;
create or replace function intake.claim_email(rid uuid,what text) returns uuid language plpgsql security definer set search_path='' as $$
declare app uuid;
begin
 select id into app from intake.applications where request_id=rid and (what<>'acceptance' or status='Approved') for share;
 if not found then return null; end if;
 insert into intake.emails as e(application_id,kind) values(app,what)
 on conflict(application_id,kind) do update set state='sending',attempts=e.attempts+1,updated_at=now()
 where e.attempts<10 and (e.state='failed' or (e.state='sending' and e.updated_at<now()-interval '2 minutes'));
 if not found then return null; end if;
 return app;
end $$;
create function intake.email_round(app uuid,what text) returns int language sql stable security definer set search_path='' as $$
 select round from intake.emails where application_id=app and kind=what
$$;
-- A reviewer deliberately sends an email again. A new round is a new email to the provider; after a
-- failure the round stays the same, so an email that did go out unnoticed isn't delivered twice.
create function intake.repeat_email(app uuid,what text) returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if intake.reviewer() is null then raise exception 'Forbidden'; end if;
 perform from intake.applications where id=app and (what<>'acceptance' or status='Approved') for share;
 if not found then return null; end if;
 insert into intake.emails as e(application_id,kind) values(app,what)
 on conflict(application_id,kind) do update set state='sending',attempts=e.attempts+1,updated_at=now(),
  round=e.round+case when e.state in ('sent','delayed','delivered') then 1 else 0 end
 where e.attempts<10 and (e.state='failed' or (e.state in ('sent','delayed','delivered') and e.updated_at<now()-interval '1 minute')
  or (e.state='sending' and e.updated_at<now()-interval '2 minutes'))
 returning round into n;
 return n;
end $$;

-- What the email provider reports back after sending.
alter table intake.emails drop constraint emails_state_check;
alter table intake.emails add constraint emails_state_check
 check(state in ('sending','sent','failed','delayed','delivered','bounced','complained'));
-- Records a delivery report. Late or repeated reports never undo a final one. Returns true when
-- an email has just turned out to be undeliverable.
create function intake.email_event(app uuid,what text,sending int,report text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if report not in ('failed','delayed','delivered','bounced','complained') then raise exception 'Unknown report'; end if;
 update intake.emails set state=report,updated_at=now()
 where application_id=app and kind=what and round=sending and case report
  when 'delayed' then state in ('sending','sent')
  when 'failed' then state in ('sending','sent','delayed')
  when 'delivered' then state in ('sending','sent','delayed','failed')
  when 'bounced' then state not in ('bounced','complained')
  else state<>'complained' end;
 return found and report='bounced';
end $$;

-- Submissions that were turned away, as daily totals. Nothing about who or what.
create table intake.problems (
 day date not null default current_date,
 kind text not null check(kind in ('unavailable','rejected','limited','conflict','bot')),
 total int not null default 1,
 primary key(day,kind)
);
alter table intake.problems enable row level security;
create function intake.count_problem(what text) returns void language sql security definer set search_path='' as $$
 insert into intake.problems as p(kind) values(what) on conflict(day,kind) do update set total=p.total+1
$$;

-- Regular work: when each task last succeeded, was last tried, and how often it was tried since.
create table intake.tasks (
 task text primary key check(task in ('check','backup','retention','summary')),
 done_at timestamptz,
 tried_at timestamptz not null default now(),
 attempts int not null default 0
);
alter table intake.tasks enable row level security;
-- Claims a task if it is due, so overlapping runs never do it twice. One that didn't finish, for
-- whatever reason, is due again after ten minutes.
create function intake.claim_task(what text,after timestamptz) returns boolean language plpgsql security definer set search_path='' as $$
begin
 insert into intake.tasks as t(task,attempts) values(what,1)
 on conflict(task) do update set tried_at=now(),attempts=t.attempts+1
 where (t.done_at is null or t.done_at<after) and t.tried_at<now()-interval '10 minutes';
 return found;
end $$;
create function intake.finish_task(what text) returns void language sql security definer set search_path='' as $$
 insert into intake.tasks(task,done_at) values(what,now())
 on conflict(task) do update set done_at=now(),tried_at=now(),attempts=0
$$;

-- The notice promises deletion within 12 months, so this runs three days ahead of that date. Reviews
-- and email records go with the application; the log keeps how many, not whose.
create function intake.expire() returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
 delete from intake.applications where created_at<now()-interval '12 months'+interval '3 days';
 get diagnostics n=row_count;
 if n>0 then insert into intake.audit(action,detail) values('applications.expired',n||case n when 1 then ' application' else ' applications' end); end if;
 delete from intake.audit where at<now()-interval '12 months';
 delete from intake.problems where day<current_date-90;
 delete from intake.buckets where expires<=now();
 return n;
end $$;

-- Totals for monitoring. No names, addresses or references.
create function intake.vitals() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'tasks',(select coalesce(jsonb_object_agg(task,jsonb_build_object('done',done_at,'attempts',attempts)),'{}') from intake.tasks),
  'received',(select count(*) from intake.applications where created_at>now()-interval '7 days'),
  'waiting',(select count(*) from intake.applications where status='Received'),
  'expiring',(select count(*) from intake.applications where created_at<now()-interval '11 months'),
  'overdue',(select count(*) from intake.applications where created_at<now()-interval '12 months'),
  'unsent',(select count(*) from intake.emails where state='failed' and attempts>=3 and updated_at>now()-interval '7 days'),
  'undelivered',(select count(*) from intake.emails where state in ('bounced','complained') and updated_at>now()-interval '7 days'),
  'emailed',(select count(*) from intake.emails where state in ('sent','delayed','delivered') and updated_at>now()-interval '7 days'),
  'rejected',(select coalesce(sum(total),0) from intake.problems where kind='rejected' and day>=current_date-1),
  'turnedAway',(select coalesce(jsonb_object_agg(kind,n),'{}') from (select kind,sum(total) as n from intake.problems where day>current_date-7 group by kind) k))
$$;

revoke all on all functions in schema intake from public;
grant execute on all functions in schema intake to circles_web;

-- A separate login that can read everything here and change nothing. Only the backup uses it.
create role circles_backup login noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage on schema intake to circles_backup;
grant select on intake.applications,intake.history,intake.emails,intake.audit,intake.problems,intake.admins,intake.deployment to circles_backup;
create policy backup on intake.applications for select to circles_backup using (true);
create policy backup on intake.history for select to circles_backup using (true);
create policy backup on intake.emails for select to circles_backup using (true);
create policy backup on intake.audit for select to circles_backup using (true);
create policy backup on intake.problems for select to circles_backup using (true);
create policy backup on intake.admins for select to circles_backup using (true);
create policy backup on intake.deployment for select to circles_backup using (true);

do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if exists(select from pg_roles where rolname=r) then
   execute format('revoke all on schema intake from %I',r);
   execute format('revoke all on all tables in schema intake from %I',r);
   execute format('revoke all on all functions in schema intake from %I',r);
  end if;
 end loop;
end $$;
commit;
