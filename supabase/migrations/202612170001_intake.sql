begin;
create role circles_web login noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
create schema intake;
revoke all on schema intake from public;
grant usage on schema intake to circles_web;
alter default privileges in schema intake revoke execute on functions from public;

create table intake.deployment (
 singleton boolean primary key default true check(singleton),
 environment text not null check(environment in ('development','preview','production'))
);
create table intake.admins (user_id uuid primary key);
create table intake.buckets (
 bucket text primary key check(length(bucket)=64), attempts integer not null,
 expires timestamptz not null
);
create index on intake.buckets(expires);
create type intake.status as enum ('Received','Under review','Waitlisted','Approved','Declined');

create table intake.applications (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 fingerprint text not null check(length(fingerprint)=64),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 "fullName" text not null check(length(trim("fullName")) between 1 and 120),
 email text unique not null check(email=lower(trim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' and length(email)<=254),
 whatsapp text not null check(whatsapp='' or whatsapp ~ '^[+][1-9][0-9]{6,14}$'),
 city text not null check(length(trim(city)) between 1 and 100),
 country text not null check(length(trim(country)) between 1 and 100),
 role text not null check(role in ('Founder or business owner','Creative or designer','Investor','Operator or professional','Artist','Developer or product builder','Building something new','Other')),
 industries text[] not null check(cardinality(industries) between 1 and 11 and industries <@ array['Fashion','Technology','Design','Art and culture','Entrepreneurship','Finance and investment','Architecture','Hospitality','Music','Media','Other']),
 projects text not null check(length(trim(projects)) between 1 and 1200),
 website text not null check(website='' or (length(website)<=500 and website ~* '^https?://[^[:space:]]+$')),
 "workNote" text not null check(length("workNote")<=240),
 instagram text not null check(instagram ~ '^@?[a-zA-Z0-9._]{0,30}$'),
 linkedin text not null check(linkedin='' or (length(linkedin)<=500 and linkedin ~* '^https?://[^[:space:]]+$')),
 social text not null check(social='' or (length(social)<=500 and social ~* '^https?://[^[:space:]]+$')),
 travel text not null check(travel in ('Occasionally','1–2 times a year','3–5 times a year','6–10 times a year','Frequently','Prefer not to answer')),
 source text not null check(source in ('Referred by someone','Instagram','An event or gathering','A friend or colleague','Other')),
 referral text not null check(length(referral)<=120 and (source='Referred by someone' or referral='')),
 motivation text not null check(length(trim(motivation)) between 1 and 1200),
 benefits text[] not null check(cardinality(benefits) between 1 and 8 and benefits <@ array['Meaningful introductions','Business opportunities and collaborations','Private gatherings','Access to trusted services','Travel and transportation','Dining and experiences','Finding clients or partners','Meeting people with shared interests']),
 contribution text not null check(length(trim(contribution)) between 1 and 1200),
 comments text not null check(length(comments)<=1200),
 status intake.status not null default 'Received',
 form_version integer not null check(form_version=1),
 notice_version text not null check(notice_version='2026-12-17'),
 acknowledged_at timestamptz not null default now(),
 marketing boolean not null default false
);
create index on intake.applications(status,created_at desc);
create index on intake.applications(created_at desc);
create index on intake.applications using gin(industries);

create table intake.history (
 id uuid primary key default gen_random_uuid(),
 application_id uuid not null references intake.applications on delete cascade,
 reviewer uuid not null,
 created_at timestamptz not null default now(),
 previous intake.status not null, status intake.status not null,
 note text not null check(length(note)<=3000),
 check(previous<>status or length(trim(note))>0)
);
create index on intake.history(application_id,created_at desc);

alter table intake.admins enable row level security;
alter table intake.deployment enable row level security;
alter table intake.buckets enable row level security;
alter table intake.applications enable row level security;
alter table intake.history enable row level security;
create function intake.reviewer() returns uuid language sql stable security definer set search_path='' as $$
 select user_id from intake.admins where user_id=nullif(current_setting('circles.reviewer',true),'')::uuid
$$;
create policy read_apps on intake.applications for select to circles_web using ((select intake.reviewer()) is not null);
create policy delete_apps on intake.applications for delete to circles_web using ((select intake.reviewer()) is not null);
create policy read_history on intake.history for select to circles_web using ((select intake.reviewer()) is not null);
grant select, delete on intake.applications to circles_web;
grant select on intake.history to circles_web;

create function intake.attempt(env text, k text) returns boolean language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if not exists(select from intake.deployment where environment=env) then raise exception 'Wrong environment'; end if;
 delete from intake.buckets where expires<=now();
 insert into intake.buckets values(k,1,now()+interval '15 minutes')
 on conflict(bucket) do update set attempts=intake.buckets.attempts+1 returning attempts into n;
 return n<=8;
end $$;

create function intake.receive(rid uuid,digest text,a jsonb,version_no int,notice text,opt_in boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 insert into intake.applications(request_id,fingerprint,"fullName",email,whatsapp,city,country,role,industries,projects,website,"workNote",instagram,linkedin,social,travel,source,referral,motivation,benefits,contribution,comments,form_version,notice_version,marketing)
 values(rid,digest,a->>'fullName',a->>'email',a->>'whatsapp',a->>'city',a->>'country',a->>'role',
 array(select jsonb_array_elements_text(a->'industries')),a->>'projects',a->>'website',a->>'workNote',a->>'instagram',a->>'linkedin',a->>'social',a->>'travel',a->>'source',a->>'referral',a->>'motivation',array(select jsonb_array_elements_text(a->'benefits')),a->>'contribution',a->>'comments',version_no,notice,opt_in)
 on conflict do nothing;
 return found or exists(select from intake.applications where request_id=rid and fingerprint=digest);
end $$;

create function intake.review(app uuid,expected timestamptz,new_status intake.status,commentary text)
returns boolean language plpgsql security definer set search_path='' as $$
declare old_status intake.status; actor uuid := intake.reviewer();
begin
 if actor is null then raise exception 'Forbidden'; end if;
 select status into old_status from intake.applications where id=app and updated_at=expected for update;
 if not found then return false; end if;
 insert into intake.history(application_id,reviewer,previous,status,note) values(app,actor,old_status,new_status,commentary);
 update intake.applications set status=new_status,updated_at=clock_timestamp() where id=app;
 return true;
end $$;
revoke all on all functions in schema intake from public;
grant execute on all functions in schema intake to circles_web;
commit;
