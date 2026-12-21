-- Emails about applications, the reviewers' audit log, and per-account limits.
begin;

-- The privacy notice now covers email delivery, the audit log and member accounts.
alter table intake.applications drop constraint applications_notice_version_check;
alter table intake.applications add constraint applications_notice_version_check
 check(notice_version in ('2026-12-17','2026-12-21'));

-- Same counter as intake.attempt, with a ceiling chosen by the server.
create function intake.attempt(env text,k text,ceiling int) returns boolean language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if not exists(select from intake.deployment where environment=env) then raise exception 'Wrong environment'; end if;
 delete from intake.buckets where expires<=now();
 insert into intake.buckets values(k,1,now()+interval '15 minutes')
 on conflict(bucket) do update set attempts=intake.buckets.attempts+1 returning attempts into n;
 return n<=ceiling;
end $$;

-- Who did what, and when. The website can add to it and reviewers can read it; it has no way to
-- change or remove an entry. No names or answers: an application is its reference only, so the entry
-- survives the application's erasure without keeping personal data. Entries expire after 12 months.
create table intake.audit (
 id bigint generated always as identity primary key,
 at timestamptz not null default now(),
 actor uuid,
 action text not null check(action ~ '^[a-z_.]{3,40}$'),
 application_id uuid,
 detail text not null default '' check(length(detail)<=200)
);
create index on intake.audit(at desc);
alter table intake.audit enable row level security;
create policy read_audit on intake.audit for select to circles_web using ((select intake.reviewer()) is not null);
grant select on intake.audit to circles_web;

create function intake.record(what text,app uuid,about text) returns void language plpgsql security definer set search_path='' as $$
begin
 if intake.reviewer() is null then raise exception 'Forbidden'; end if;
 delete from intake.audit where at<now()-interval '12 months';
 insert into intake.audit(actor,action,application_id,detail) values(intake.reviewer(),what,app,left(coalesce(about,''),200));
end $$;
-- Refusals happen before anyone is an authorised reviewer, so only these kinds can be written that way.
create function intake.record_refusal(what text,who uuid,source text) returns void language plpgsql security definer set search_path='' as $$
begin
 if what not in ('signin.refused','signin.limited','code.refused','access.denied') then raise exception 'Unknown refusal'; end if;
 -- A blocked source that keeps trying is noted once per window, so it can't flood the log.
 if what='signin.limited' and exists(select from intake.audit where at>now()-interval '15 minutes' and action=what and actor is not distinct from who and detail=source) then return; end if;
 delete from intake.audit where at<now()-interval '12 months';
 insert into intake.audit(actor,action,detail) values(who,what,left(coalesce(source,''),200));
end $$;

-- One row per email about an application. Claiming is atomic, so a retried submission never sends twice.
create table intake.emails (
 application_id uuid not null references intake.applications on delete cascade,
 kind text not null check(kind in ('confirmation','notification')),
 state text not null default 'sending' check(state in ('sending','sent','failed')),
 attempts int not null default 1,
 updated_at timestamptz not null default now(),
 primary key(application_id,kind)
);
alter table intake.emails enable row level security;
create policy read_emails on intake.emails for select to circles_web using ((select intake.reviewer()) is not null);
grant select on intake.emails to circles_web;

create function intake.claim_email(rid uuid,what text) returns uuid language plpgsql security definer set search_path='' as $$
declare app uuid;
begin
 select id into app from intake.applications where request_id=rid;
 if not found then return null; end if;
 insert into intake.emails as e(application_id,kind) values(app,what)
 on conflict(application_id,kind) do update set state='sending',attempts=e.attempts+1,updated_at=now()
 where e.attempts<10 and (e.state='failed' or (e.state='sending' and e.updated_at<now()-interval '2 minutes'));
 if not found then return null; end if;
 return app;
end $$;
create function intake.email_result(app uuid,what text,ok boolean) returns void language sql security definer set search_path='' as $$
 update intake.emails set state=case when ok then 'sent' else 'failed' end,updated_at=now()
 where application_id=app and kind=what and state='sending'
$$;

revoke all on all functions in schema intake from public;
grant execute on all functions in schema intake to circles_web;

-- Supabase's public API roles have no business here, whatever a project's defaults say.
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
