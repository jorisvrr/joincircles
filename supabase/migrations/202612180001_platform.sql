-- Circles member platform: members, profiles, network, messaging, gatherings, concierge, plans,
-- notifications and the staff schema. Every table in public has row-level security keyed on
-- auth.uid(); anything that touches more than one member's rows goes through a security-definer
-- function with an empty search_path. Nothing here is exposed to the anon role.
begin;
-- Helpers are declared before some of the tables they read; their bodies are checked when first run.
set local check_function_bodies = off;

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create schema admin;
revoke all on schema admin from public;
grant usage on schema admin to circles_web;

-- Reference data ----------------------------------------------------------------------------------

create table public.communities (
  slug text primary key check (slug ~ '^[a-z_]{2,30}$'),
  name text not null,
  grp text not null check (grp in ('business', 'creative', 'professional')),
  position int not null unique
);
insert into public.communities (slug, name, grp, position) values
  ('founders', 'Founders', 'business', 1), ('entrepreneurs', 'Entrepreneurs', 'business', 2),
  ('investors', 'Investors', 'business', 3), ('operators', 'Operators', 'business', 4),
  ('executives', 'Executives', 'business', 5), ('creatives', 'Creatives', 'creative', 6),
  ('artists', 'Artists', 'creative', 7), ('designers', 'Designers', 'creative', 8),
  ('architects', 'Architects', 'creative', 9), ('photographers', 'Photographers', 'creative', 10),
  ('fashion', 'Fashion', 'creative', 11), ('musicians', 'Musicians', 'creative', 12),
  ('filmmakers', 'Filmmakers', 'creative', 13), ('writers', 'Writers', 'creative', 14),
  ('engineers', 'Engineers', 'professional', 15), ('technology', 'Technology', 'professional', 16),
  ('product_builders', 'Product builders', 'professional', 17), ('consultants', 'Consultants', 'professional', 18),
  ('finance', 'Finance', 'professional', 19), ('hospitality', 'Hospitality', 'professional', 20),
  ('independents', 'Independents', 'professional', 21), ('developers', 'Developers', 'professional', 22);

create table public.interests (
  name text primary key,
  position int not null unique
);
insert into public.interests (name, position) values
  ('Entrepreneurship', 1), ('Arts & culture', 2), ('Travel', 3), ('Technology', 4), ('Design', 5),
  ('Architecture', 6), ('Hospitality', 7), ('Sport & wellness', 8), ('Food & wine', 9), ('Fashion', 10),
  ('Music', 11), ('Film', 12), ('Investing', 13), ('Books', 14);

-- Platform settings -------------------------------------------------------------------------------
-- Switches for the whole platform, changed in the review room and enforced here, not only in the
-- interface. Going from private beta to launch is a change of these values, never of the data.
create table private.settings (
  key text primary key check (key in ('beta', 'maintenance', 'applications', 'member_access', 'invitations',
    'concierge', 'feed', 'discovery', 'messaging', 'gatherings', 'survey', 'invitation_days')),
  value jsonb not null check (jsonb_typeof(value) in ('boolean', 'number')),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check ((key = 'invitation_days') = (jsonb_typeof(value) = 'number')),
  check (key <> 'invitation_days' or (value #>> '{}')::numeric between 1 and 30)
);
insert into private.settings (key, value) values ('beta', 'true'), ('maintenance', 'false'), ('applications', 'true'),
  ('member_access', 'true'), ('invitations', 'true'), ('concierge', 'false'), ('feed', 'true'), ('discovery', 'true'),
  ('messaging', 'true'), ('gatherings', 'true'), ('survey', 'false'), ('invitation_days', '7');
alter table private.settings enable row level security;
create function private.enabled(feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value = 'true'::jsonb from private.settings where key = feature), false)
$$;
-- Whether the platform is open to this person at all. Staff can always get in, to put things right.
create function private.open_for(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.enabled('member_access') and not private.enabled('maintenance'))
    or exists (select 1 from admin.staff where user_id = uid)
$$;
create function private.require_feature(feature text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.enabled(feature) then raise exception 'This part of Circles isn''t open right now' using errcode = 'P0001'; end if;
end $$;

-- Members and profiles ----------------------------------------------------------------------------

-- Number 1 is held for the founder and only assigned by admin.bootstrap_founder().
create sequence public.membership_number start 2;

create table public.members (
  id uuid primary key references auth.users on delete cascade,
  number int not null unique default nextval('public.membership_number') check (number > 0),
  -- invited: the account waits for its code. onboarding: the member is setting up their profile and is
  -- not visible to anyone. active: a member. Applying and being approved live in intake, not here.
  status text not null default 'invited'
    check (status in ('invited', 'onboarding', 'active', 'suspended', 'revoked')),
  onboarding_step text not null default 'name' check (onboarding_step in ('name', 'photo', 'place', 'work', 'about',
    'interests', 'links', 'preferences', 'card')),
  -- A group of testers, named by staff, and accounts that are left out of every figure.
  cohort text not null default '' check (length(cohort) <= 40),
  is_test boolean not null default false,
  designation text not null default 'member' check (designation in ('member', 'founder')),
  application_id uuid unique,
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  status_changed_at timestamptz not null default now(),
  -- Which privacy notice for members they confirmed, and when.
  notice_version text check (notice_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  notice_at timestamptz
);
alter sequence public.membership_number owned by public.members.number;

create table public.profiles (
  member_id uuid primary key references public.members on delete cascade,
  handle text unique check (
    handle ~ '^[a-z0-9_.]{1,30}$' and handle !~ '^[.]' and handle !~ '[.]$' and strpos(handle, '..') = 0
  ),
  first_name text not null default '' check (length(first_name) <= 60),
  last_name text not null default '' check (length(last_name) <= 60),
  full_name text not null generated always as (btrim(first_name || ' ' || last_name)) stored,
  preferred_name text not null default '' check (length(preferred_name) <= 40),
  pronouns text not null default '' check (length(pronouns) <= 40),
  headline text not null default '' check (length(headline) <= 80),
  company text not null default '' check (length(company) <= 80),
  industry text not null default '' check (industry in ('', 'Fashion', 'Technology', 'Design', 'Art and culture',
    'Entrepreneurship', 'Finance and investment', 'Architecture', 'Hospitality', 'Music', 'Media', 'Other')),
  city text not null default '' check (length(city) <= 100),
  region text not null default '' check (length(region) <= 100),
  country text not null default '' check (length(country) <= 100),
  country_code text not null default '' check (country_code ~ '^([A-Z]{2})?$'),
  bio text not null default '' check (length(bio) <= 600),
  currently text not null default '' check (length(currently) <= 400),
  looking_for text not null default '' check (length(looking_for) <= 400),
  communities text[] not null default '{}' check (cardinality(communities) <= 6),
  specialties text[] not null default '{}' check (cardinality(specialties) <= 8),
  interests text[] not null default '{}' check (cardinality(interests) <= 10),
  open_to text[] not null default '{}' check (open_to <@ array['coffee', 'collaborators', 'introductions',
    'advising', 'mentoring', 'hiring', 'new_work', 'investing', 'speaking', 'studio_visits']),
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 4),
  avatar_path text check (avatar_path ~ '^[0-9a-f-]{36}/[a-z0-9-]{8,64}[.](jpg|webp|png)$'),
  visibility text not null default 'members' check (visibility in ('only_me', 'connections', 'members')),
  show_currently text not null default 'connections' check (show_currently in ('only_me', 'connections', 'members')),
  show_communities text not null default 'members' check (show_communities in ('only_me', 'connections', 'members')),
  show_interests text not null default 'members' check (show_interests in ('only_me', 'connections', 'members')),
  show_open_to text not null default 'members' check (show_open_to in ('only_me', 'connections', 'members')),
  show_gatherings text not null default 'connections' check (show_gatherings in ('only_me', 'connections', 'members')),
  show_links text not null default 'connections' check (show_links in ('only_me', 'connections', 'members')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_name on public.profiles (lower(full_name));
create index profiles_communities on public.profiles using gin (communities);
create index profiles_interests on public.profiles using gin (interests);
create index profiles_country on public.profiles (country_code);

create table public.member_settings (
  member_id uuid primary key references public.members on delete cascade,
  message_audience text not null default 'connections' check (message_audience in ('connections', 'requests')),
  notify_connections boolean not null default true,
  notify_messages boolean not null default true,
  notify_mentions boolean not null default true,
  notify_replies boolean not null default true,
  notify_gatherings boolean not null default true,
  notify_concierge boolean not null default true,
  notify_announcements boolean not null default true,
  -- One quiet email when something has waited unread for a while. Off unless a member asks for it.
  email_updates boolean not null default false,
  -- When the member first saw the welcome.
  welcomed_at timestamptz,
  preview text not null default 'general' check (preview in ('general', 'full')),
  push boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Staff, audit and reservations (admin schema: never exposed through the API) ---------------------

create table admin.staff (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('founder', 'admin', 'moderator', 'concierge')),
  granted_at timestamptz not null default now(),
  note text not null default ''
);
create table admin.actions (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null,
  action text not null check (action ~ '^[a-z_.]{3,40}$'),
  target_member uuid,
  target_kind text not null default '' check (length(target_kind) <= 20),
  target_id uuid,
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index on admin.actions (created_at desc);
create index on admin.actions (target_member, created_at desc);
-- Temporary access codes: single use, short-lived, locked after five wrong tries. Only a keyed hash
-- (HMAC-SHA256 under a server secret, bound to the email address) is stored, never the code.
create table admin.access_codes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members on delete cascade,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  attempts int not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);
create index on admin.access_codes (member_id, created_at desc);
create unique index access_codes_one_open on admin.access_codes (member_id) where used_at is null and revoked_at is null;
create table admin.reserved_handles (
  handle text primary key,
  member_number int
);
insert into admin.reserved_handles (handle) select unnest(array['circles', 'circlesapp', 'concierge', 'admin',
  'administrator', 'support', 'help', 'helpdesk', 'official', 'staff', 'team', 'moderator', 'mod', 'security',
  'system', 'root', 'founder', 'founders', 'member', 'members', 'everyone', 'here', 'all', 'me', 'you', 'null',
  'undefined']);
insert into admin.reserved_handles values ('joris', 1);

alter table admin.staff enable row level security;
alter table admin.actions enable row level security;
alter table admin.access_codes enable row level security;
alter table admin.reserved_handles enable row level security;

-- Relationship helpers ----------------------------------------------------------------------------

create function private.status(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select status from public.members where id = uid
$$;
-- An active member. For whoever is asking, the platform must also be open to them.
create function private.is_active(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.status(uid) = 'active', false)
    and (uid is distinct from auth.uid() or private.open_for(uid))
$$;
-- A member may write their own profile from the moment they start setting it up.
create function private.may_edit() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.status(auth.uid()) in ('onboarding', 'active'), false) and private.open_for(auth.uid())
$$;
create function private.connected(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connections
    where status = 'accepted' and ((requester = a and addressee = b) or (requester = b and addressee = a)))
$$;
create function private.blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
    where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;
-- Can viewer see the member at all? Active, not blocked either way, and allowed by their visibility.
create function private.visible(viewer uuid, other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select viewer = other or (
    private.is_active(viewer) and private.is_active(other) and not private.blocked(viewer, other)
    and exists (select 1 from public.profiles p where p.member_id = other and (
      p.visibility = 'members' or (p.visibility = 'connections' and private.connected(viewer, other)))))
$$;
create function private.shows(audience text, relation text) returns boolean
language sql immutable set search_path = '' as $$
  select relation = 'self' or audience = 'members' or (audience = 'connections' and relation = 'connection')
$$;
create function private.share_ground(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles pa, public.profiles pb
      where pa.member_id = a and pb.member_id = b and pa.communities && pb.communities)
    or exists (select 1 from public.gathering_guests ga join public.gathering_guests gb using (gathering_id)
      where ga.member_id = a and gb.member_id = b and ga.state = 'attending' and gb.state = 'attending')
    or exists (select 1 from public.gatherings g join public.gathering_guests gg on gg.gathering_id = g.id
      where gg.state = 'attending' and ((g.host = a and gg.member_id = b) or (g.host = b and gg.member_id = a)))
$$;

-- Per-member, per-action rate limits for everything a member can write.
create table private.throttles (
  member_id uuid not null,
  action text not null,
  window_start timestamptz not null,
  hits int not null,
  primary key (member_id, action)
);
create function private.throttle(act text, max_hits int, span interval) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then return; end if;
  insert into private.throttles as t values (auth.uid(), act, now(), 1)
  on conflict on constraint throttles_pkey do update set
    hits = case when t.window_start < now() - span then 1 else t.hits + 1 end,
    window_start = case when t.window_start < now() - span then now() else t.window_start end
  returning t.hits into n;
  if n > max_hits then raise exception 'Too many requests' using errcode = 'P0429'; end if;
end $$;

create function private.require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active(auth.uid()) then raise exception 'Not an active member' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- Profile guard: normalise and validate handles, vocabulary and links ---------------------------

create function private.valid_link(link jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare kind text := link ->> 'kind'; url text := link ->> 'url'; host text;
begin
  if jsonb_typeof(link) <> 'object' or kind is null or url is null then return false; end if;
  if kind not in ('website', 'linkedin', 'instagram', 'portfolio') or length(url) > 300 then return false; end if;
  -- https only; no credentials, ports, IP addresses or whitespace; a real domain.
  if url !~ '^https://[a-z0-9.-]+[.][a-z]{2,24}(/[^[:space:]]*)?$' then return false; end if;
  host := substring(url from '^https://([a-z0-9.-]+)');
  if host ~ '^[0-9.]+$' or host ~ '[.][.]' or host ~ '^[.-]' then return false; end if;
  if kind = 'linkedin' and host !~ '(^|[.])linkedin[.]com$' then return false; end if;
  if kind = 'instagram' and host !~ '(^|[.])instagram[.]com$' then return false; end if;
  return true;
end $$;

create function private.profile_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare holder int; mine int;
begin
  new.handle := nullif(lower(ltrim(btrim(new.handle), '@')), '');
  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  new.specialties := array(select btrim(t) from unnest(new.specialties) with ordinality as x(t, n)
    where btrim(t) <> '' order by n);
  if exists (select 1 from unnest(new.specialties) t where length(t) > 40 or t ~ '[[:cntrl:]<>]') then
    raise exception 'A specialty can be up to 40 characters' using errcode = '22023';
  end if;
  if new.handle is distinct from old.handle and new.handle is not null then
    select member_number into holder from admin.reserved_handles where handle = new.handle;
    if found then
      select number into mine from public.members where id = new.member_id;
      if holder is null or holder <> mine then
        raise exception 'That handle is reserved.' using errcode = 'P0001';
      end if;
    end if;
  end if;
  if exists (select 1 from unnest(new.communities) c where c not in (select slug from public.communities)) then
    raise exception 'Unknown community' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(new.interests) i where i not in (select name from public.interests)) then
    raise exception 'Unknown interest' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(new.links) l where not private.valid_link(l)) then
    raise exception 'Links must be https addresses on their own site' using errcode = '22023';
  end if;
  if new.avatar_path is not null and split_part(new.avatar_path, '/', 1) <> new.member_id::text then
    raise exception 'Photo must be your own upload' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profile_guard before insert or update on public.profiles
  for each row execute function private.profile_guard();

-- Network: connections, blocks, reports ----------------------------------------------------------

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.members on delete cascade,
  addressee uuid not null references public.members on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  note text not null default '' check (length(note) <= 300),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester <> addressee)
);
create unique index connections_pair on public.connections (least(requester, addressee), greatest(requester, addressee));
create index on public.connections (addressee, status);

create table public.blocks (
  blocker uuid not null references public.members on delete cascade,
  blocked uuid not null references public.members on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index on public.blocks (blocked);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references public.members on delete set null,
  subject uuid references public.members on delete set null,
  kind text not null check (kind in ('member', 'post', 'comment', 'message', 'gathering')),
  target_id uuid,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'impersonation', 'safety', 'other')),
  note text not null default '' check (length(note) <= 1000),
  excerpt text not null default '' check (length(excerpt) <= 4000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution text not null default '' check (length(resolution) <= 1000)
);
create index on public.reports (status, created_at desc);

-- Gatherings (defined before posts, which can reference one) -------------------------------------

create table public.gatherings (
  id uuid primary key default gen_random_uuid(),
  host uuid not null default auth.uid() references public.members on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 100),
  summary text not null default '' check (length(summary) <= 1500),
  category text not null default 'social' check (category in ('professional', 'founders', 'creative',
    'private_dinner', 'coffee', 'sport', 'cultural', 'social', 'travel', 'other')),
  visibility text not null default 'connections'
    check (visibility in ('invite_only', 'connections', 'communities', 'members')),
  communities text[] not null default '{}',
  approval text not null default 'ask' check (approval in ('ask', 'direct')),
  status text not null default 'published' check (status in ('draft', 'published', 'cancelled')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity int not null default 8 check (capacity between 1 and 500),
  area text not null default '' check (length(area) <= 120),
  cancel_note text not null default '' check (length(cancel_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (ends_at > starts_at and ends_at <= starts_at + interval '14 days'),
  check (visibility <> 'communities' or cardinality(communities) between 1 and 6)
);
create index on public.gatherings (starts_at);
create index on public.gatherings (host);

-- The exact place and arrangements: host and attending guests only.
create table public.gathering_details (
  gathering_id uuid primary key references public.gatherings on delete cascade,
  place text not null default '' check (length(place) <= 300),
  arrangements text not null default '' check (length(arrangements) <= 1000)
);

create table public.gathering_guests (
  gathering_id uuid not null references public.gatherings on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  state text not null check (state in ('invited', 'requested', 'attending', 'declined', 'left', 'removed')),
  invited_by uuid references public.members on delete set null,
  note text not null default '' check (length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (gathering_id, member_id)
);
create index on public.gathering_guests (member_id, state);

create function private.can_see_gathering(g public.gatherings, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select g.host = viewer or (
    private.is_active(viewer) and not private.blocked(viewer, g.host) and (
      exists (select 1 from public.gathering_guests gg where gg.gathering_id = g.id and gg.member_id = viewer
        and gg.state <> 'removed')
      or (g.status = 'published' and (
        g.visibility = 'members'
        or (g.visibility = 'connections' and private.connected(viewer, g.host))
        or (g.visibility = 'communities' and exists (select 1 from public.profiles p
          where p.member_id = viewer and p.communities && g.communities))))))
$$;
create function private.gathering_visible(gid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.can_see_gathering(g, viewer) from public.gatherings g where g.id = gid), false)
$$;
create function private.attending(gid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gatherings g where g.id = gid and g.host = viewer)
    or exists (select 1 from public.gathering_guests gg where gg.gathering_id = gid and gg.member_id = viewer
      and gg.state = 'attending')
$$;

-- Feed: posts, comments, reactions, mentions -----------------------------------------------------

-- Every path is a photo in the author's own folder.
create function private.own_paths(paths text[], owner uuid) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(p ~ '^[0-9a-f-]{36}/[a-z0-9-]{8,64}[.](jpg|webp|png)$' and split_part(p, '/', 1) = owner::text), true)
  from unnest(paths) p
$$;
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null default auth.uid() references public.members on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 2000),
  media text[] not null default '{}' check (cardinality(media) <= 6 and private.own_paths(media, author)),
  audience text not null default 'members' check (audience in ('members', 'connections')),
  gathering_id uuid references public.gatherings on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index on public.posts using gin (media);
create index on public.posts (created_at desc);
create index on public.posts (author, created_at desc);

create function private.can_see_post(p public.posts, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.author = viewer or (
    private.is_active(viewer) and private.is_active(p.author) and not private.blocked(viewer, p.author)
    and (p.audience = 'members' or private.connected(viewer, p.author)))
$$;
create function private.post_visible(pid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.can_see_post(p, viewer) from public.posts p where p.id = pid), false)
$$;

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts on delete cascade,
  -- A reply to a comment. One level: a reply to a reply belongs to the same thread.
  parent_id uuid references public.comments on delete cascade,
  author uuid not null default auth.uid() references public.members on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index on public.comments (post_id, created_at);
create index on public.comments (parent_id);

-- Reactions are seen only by the post's author and the member who reacted: there are no counts.
create table public.post_reactions (
  post_id uuid not null references public.posts on delete cascade,
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '🙏', '👏')),
  created_at timestamptz not null default now(),
  primary key (post_id, member_id)
);

-- Saved posts are private to whoever saved them.
create table public.saved_posts (
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  post_id uuid not null references public.posts on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, post_id)
);
create index on public.saved_posts (post_id);

create table public.mentions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.posts on delete cascade,
  comment_id uuid references public.comments on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  author uuid not null references public.members on delete cascade,
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (comment_id is null))
);
create unique index on public.mentions (coalesce(post_id, comment_id), member_id);

-- Messaging ---------------------------------------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'direct' check (kind in ('direct')),
  member_low uuid not null references public.members on delete cascade,
  member_high uuid not null references public.members on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (member_low, member_high),
  check (member_low < member_high)
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  state text not null check (state in ('active', 'request_in', 'request_out', 'declined')),
  last_read_at timestamptz not null default '-infinity',
  archived boolean not null default false,
  muted boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, member_id)
);
create index on public.conversation_members (member_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  sender uuid not null references public.members on delete cascade,
  body text not null,
  media_path text check (media_path ~ '^[0-9a-f-]{36}/[a-z0-9-]{8,64}[.](jpg|webp|png)$' and split_part(media_path, '/', 1) = sender::text),
  client_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz,
  deleted_at timestamptz,
  unique (sender, client_id),
  check ((deleted_at is null and length(body) <= 4000 and (length(btrim(body)) > 0 or media_path is not null))
    or (deleted_at is not null and body = '' and media_path is null))
);
create index on public.messages (media_path) where media_path is not null;
create index on public.messages (conversation_id, created_at desc);

create function private.conversation_state(cid uuid, viewer uuid) returns text
language sql stable security definer set search_path = '' as $$
  select cm.state from public.conversation_members cm
  join public.conversations c on c.id = cm.conversation_id
  where cm.conversation_id = cid and cm.member_id = viewer
    and private.is_active(viewer)
    and not private.blocked(c.member_low, c.member_high)
$$;
create function private.other_member(cid uuid, viewer uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when c.member_low = viewer then c.member_high else c.member_low end
  from public.conversations c where c.id = cid
$$;

-- Notifications -----------------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references public.members on delete cascade,
  category text not null check (category in ('connections', 'messages', 'mentions', 'replies', 'gatherings',
    'concierge', 'announcements', 'membership')),
  kind text not null check (kind ~ '^[a-z_]+[.][a-z_]+$'),
  actor uuid references public.members on delete cascade,
  subject_id uuid,
  link text not null default '/app/today' check (link ~ '^/app(/[a-z0-9/_@.-]*)?$'),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  pushed_at timestamptz,
  emailed_at timestamptz
);
create index on public.notifications (recipient, created_at desc);
create index on public.notifications (created_at) where pushed_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  -- Browsers' push services only, so the server never posts to an address a member made up.
  endpoint text not null unique check (endpoint ~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|web[.]push[.]apple[.]com|[a-z0-9-]+[.]notify[.]windows[.]com)/'
    and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  created_at timestamptz not null default now()
);

-- Never notifies a member about themselves, about someone blocked, or in a category they turned off.
create function private.notify(recipient uuid, category text, kind text, actor uuid, subject uuid, link text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.member_settings;
begin
  if recipient is null or recipient = actor then return; end if;
  if actor is not null and private.blocked(recipient, actor) then return; end if;
  if not private.is_active(recipient) then return; end if;
  select * into s from public.member_settings where member_id = recipient;
  if found and not (case category when 'connections' then s.notify_connections when 'messages' then s.notify_messages
    when 'mentions' then s.notify_mentions when 'replies' then s.notify_replies when 'gatherings' then s.notify_gatherings
    when 'concierge' then s.notify_concierge when 'announcements' then s.notify_announcements else true end) then
    return;
  end if;
  -- The same thing from the same person stays one line until it has been read.
  if exists (select 1 from public.notifications n where n.recipient = notify.recipient and n.kind = notify.kind
    and n.actor is not distinct from notify.actor and n.subject_id is not distinct from subject and n.read_at is null) then
    return;
  end if;
  insert into public.notifications (recipient, category, kind, actor, subject_id, link)
  values (recipient, category, kind, actor, subject, link);
end $$;

-- Concierge and plans -----------------------------------------------------------------------------

create table public.concierge_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  category text not null check (category in ('dining', 'stays', 'experiences', 'chauffeur', 'aviation', 'other')),
  title text not null check (length(btrim(title)) between 1 and 120),
  details text not null default '' check (length(details) <= 2000),
  city text not null default '' check (length(city) <= 80),
  preferred_date date,
  preferred_time text not null default '' check (length(preferred_time) <= 60),
  party_size int check (party_size between 1 and 50),
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'awaiting_member',
    'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.concierge_requests (member_id, updated_at desc);
create index on public.concierge_requests (status, updated_at desc);

create table public.concierge_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.concierge_requests on delete cascade,
  from_member boolean not null,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default clock_timestamp()
);
create index on public.concierge_messages (request_id, created_at);

create table public.concierge_proposals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.concierge_requests on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  details text not null default '' check (length(details) <= 2000),
  starts_at timestamptz,
  ends_at timestamptz,
  location text not null default '' check (length(location) <= 200),
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index on public.concierge_proposals (request_id);

create table admin.concierge_notes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.concierge_requests on delete cascade,
  author uuid not null,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
alter table admin.concierge_notes enable row level security;

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  kind text not null check (kind in ('flight', 'charter', 'airport_service', 'transport', 'dining', 'stay',
    'experience', 'arrangement')),
  title text not null check (length(btrim(title)) between 1 and 120),
  details text not null default '' check (length(details) <= 2000),
  location text not null default '' check (length(location) <= 200),
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'saved' check (status in ('saved', 'draft', 'submitted', 'pending', 'confirmed',
    'completed', 'cancelled')),
  concierge_request_id uuid references public.concierge_requests on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index on public.plans (member_id, starts_at);

create table public.itinerary_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans on delete cascade,
  position int not null default 0 check (position between 0 and 100),
  starts_at timestamptz,
  title text not null check (length(btrim(title)) between 1 and 120),
  details text not null default '' check (length(details) <= 1000),
  location text not null default '' check (length(location) <= 200)
);
create index on public.itinerary_items (plan_id, position);

-- Row-level security ------------------------------------------------------------------------------

alter table public.communities enable row level security;
alter table public.interests enable row level security;
alter table public.members enable row level security;
alter table public.profiles enable row level security;
alter table public.member_settings enable row level security;
alter table public.connections enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.gatherings enable row level security;
alter table public.gathering_details enable row level security;
alter table public.gathering_guests enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.saved_posts enable row level security;
alter table public.mentions enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.concierge_requests enable row level security;
alter table public.concierge_messages enable row level security;
alter table public.concierge_proposals enable row level security;
alter table public.plans enable row level security;
alter table public.itinerary_items enable row level security;
alter table private.throttles enable row level security;

create policy read on public.communities for select to authenticated using (true);
create policy read on public.interests for select to authenticated using (true);

create policy own on public.members for select to authenticated using (id = (select auth.uid()));

create policy own_read on public.profiles for select to authenticated using (member_id = (select auth.uid()));
create policy own_write on public.profiles for update to authenticated
  using (member_id = (select auth.uid()) and (select private.may_edit()))
  with check (member_id = (select auth.uid()));

create policy own_read on public.member_settings for select to authenticated using (member_id = (select auth.uid()));
create policy own_write on public.member_settings for update to authenticated
  using (member_id = (select auth.uid()) and (select private.may_edit())) with check (member_id = (select auth.uid()));

create policy party on public.connections for select to authenticated
  using ((select auth.uid()) in (requester, addressee) and (select private.is_active()));

create policy own on public.blocks for select to authenticated using (blocker = (select auth.uid()));

create policy own on public.reports for select to authenticated using (reporter = (select auth.uid()));

create policy visible on public.gatherings for select to authenticated
  using (private.can_see_gathering(gatherings, (select auth.uid())));
create policy host_insert on public.gatherings for insert to authenticated
  with check (host = (select auth.uid()) and (select private.is_active()) and (select private.enabled('gatherings'))
    and status in ('draft', 'published'));
create policy host_update on public.gatherings for update to authenticated
  using (host = (select auth.uid()) and (select private.is_active()) and status <> 'cancelled')
  with check (host = (select auth.uid()) and status in ('draft', 'published'));

create policy attending on public.gathering_details for select to authenticated
  using ((select private.is_active()) and private.attending(gathering_id, (select auth.uid())));
create policy host_write on public.gathering_details for all to authenticated
  using (exists (select 1 from public.gatherings g where g.id = gathering_id and g.host = (select auth.uid())))
  with check (exists (select 1 from public.gatherings g where g.id = gathering_id and g.host = (select auth.uid())
    and g.status <> 'cancelled'));

-- Guests: the host sees everyone; a guest sees their own row and, once attending, who else is.
create policy visible on public.gathering_guests for select to authenticated using (
  (select private.is_active()) and (
    member_id = (select auth.uid())
    or exists (select 1 from public.gatherings g where g.id = gathering_id and g.host = (select auth.uid()))
    or (state = 'attending' and private.attending(gathering_id, (select auth.uid()))
      and not private.blocked(member_id, (select auth.uid())))));

create policy visible on public.posts for select to authenticated using (private.can_see_post(posts, (select auth.uid())));
create policy author_insert on public.posts for insert to authenticated
  with check (author = (select auth.uid()) and (select private.is_active()) and (select private.enabled('feed'))
    and (gathering_id is null or private.gathering_visible(gathering_id, (select auth.uid()))));
create policy author_update on public.posts for update to authenticated
  using (author = (select auth.uid()) and (select private.is_active())) with check (author = (select auth.uid()));
create policy author_delete on public.posts for delete to authenticated using (author = (select auth.uid()));

create policy visible on public.comments for select to authenticated using (
  private.post_visible(post_id, (select auth.uid())) and not private.blocked(author, (select auth.uid())));
create policy author_insert on public.comments for insert to authenticated with check (
  author = (select auth.uid()) and (select private.is_active()) and (select private.enabled('feed')) and private.post_visible(post_id, (select auth.uid())));
create policy author_update on public.comments for update to authenticated
  using (author = (select auth.uid()) and (select private.is_active())) with check (author = (select auth.uid()));
create policy remove on public.comments for delete to authenticated using (
  author = (select auth.uid())
  or exists (select 1 from public.posts p where p.id = post_id and p.author = (select auth.uid())));

create policy visible on public.post_reactions for select to authenticated using (
  member_id = (select auth.uid())
  or exists (select 1 from public.posts p where p.id = post_id and p.author = (select auth.uid())
    and not private.blocked(member_id, p.author)));
create policy own_insert on public.post_reactions for insert to authenticated with check (
  member_id = (select auth.uid()) and (select private.is_active()) and (select private.enabled('feed'))
  and private.post_visible(post_id, (select auth.uid())));
create policy own_update on public.post_reactions for update to authenticated
  using (member_id = (select auth.uid())) with check (member_id = (select auth.uid()));
create policy own_delete on public.post_reactions for delete to authenticated using (member_id = (select auth.uid()));

create policy own on public.saved_posts for select to authenticated using (member_id = (select auth.uid()));
create policy own_insert on public.saved_posts for insert to authenticated with check (
  member_id = (select auth.uid()) and (select private.is_active()) and private.post_visible(post_id, (select auth.uid())));
create policy own_delete on public.saved_posts for delete to authenticated using (member_id = (select auth.uid()));

create policy involved on public.mentions for select to authenticated
  using ((member_id = (select auth.uid()) or author = (select auth.uid())) and (select private.is_active()));

create policy participant on public.conversations for select to authenticated
  using (private.conversation_state(id, (select auth.uid())) is not null);
create policy participant on public.conversation_members for select to authenticated
  using (private.conversation_state(conversation_id, (select auth.uid())) is not null);
create policy own_update on public.conversation_members for update to authenticated
  using (member_id = (select auth.uid()) and (select private.is_active())) with check (member_id = (select auth.uid()));
-- A request's text stays hidden from the recipient until they accept it.
create policy readable on public.messages for select to authenticated using (
  case private.conversation_state(conversation_id, (select auth.uid()))
    when 'active' then true
    when 'request_out' then sender = (select auth.uid())
    else false end);

create policy own on public.notifications for select to authenticated
  using (recipient = (select auth.uid()) and (select private.is_active()));
create policy own_update on public.notifications for update to authenticated
  using (recipient = (select auth.uid())) with check (recipient = (select auth.uid()));
create policy own_delete on public.notifications for delete to authenticated using (recipient = (select auth.uid()));

create policy own on public.push_subscriptions for all to authenticated
  using (member_id = (select auth.uid())) with check (member_id = (select auth.uid()) and (select private.is_active()));

create policy own on public.concierge_requests for select to authenticated
  using (member_id = (select auth.uid()) and (select private.is_active()));
create policy own_insert on public.concierge_requests for insert to authenticated
  with check (member_id = (select auth.uid()) and (select private.is_active()) and (select private.enabled('concierge'))
    and status = 'submitted');
create policy own on public.concierge_messages for select to authenticated using (
  (select private.is_active()) and exists (select 1 from public.concierge_requests r
    where r.id = request_id and r.member_id = (select auth.uid())));
create policy own on public.concierge_proposals for select to authenticated using (
  (select private.is_active()) and status <> 'withdrawn' and exists (select 1 from public.concierge_requests r
    where r.id = request_id and r.member_id = (select auth.uid())));

create policy own on public.plans for all to authenticated
  using (member_id = (select auth.uid()) and (select private.is_active()))
  with check (member_id = (select auth.uid()) and (select private.is_active()));
create policy own on public.itinerary_items for all to authenticated
  using (exists (select 1 from public.plans p where p.id = plan_id and p.member_id = (select auth.uid()))
    and (select private.is_active()))
  with check (exists (select 1 from public.plans p where p.id = plan_id and p.member_id = (select auth.uid())));

-- The directory: one row per member the viewer may see, each section masked by its audience. ------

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

-- Triggers that keep timestamps, mentions and notifications in step -------------------------------

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch before update on public.gatherings for each row execute function private.touch();
create trigger touch before update on public.concierge_requests for each row execute function private.touch();
create trigger touch before update on public.plans for each row execute function private.touch();
create trigger touch before update on public.member_settings for each row execute function private.touch();

create function private.edited() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end $$;
create trigger edited before update on public.posts for each row execute function private.edited();
create trigger edited before update on public.comments for each row execute function private.edited();

-- Handles mentioned in a body: "@name" not inside an email address.
create function private.mentioned(body text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct rtrim(m[2], '.')), '{}')
  from regexp_matches(lower(body), '(^|[^a-z0-9_.@])@([a-z0-9_][a-z0-9_.]{0,29})', 'g') as m
$$;

create function private.post_written() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if tg_op = 'INSERT' then perform private.throttle('post', 30, interval '1 day'); end if;
  for target in select p.member_id from public.profiles p where p.handle = any (private.mentioned(new.body))
  loop
    if private.can_see_post(new, target) and target <> new.author then
      insert into public.mentions (post_id, member_id, author) values (new.id, target, new.author)
      on conflict do nothing;
      if found then
        perform private.notify(target, 'mentions', 'post.mention', new.author, new.id, '/app/posts/' || new.id);
      end if;
    end if;
  end loop;
  return null;
end $$;
create trigger written after insert or update of body on public.posts
  for each row execute function private.post_written();

create function private.comment_written() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid; answered uuid; post public.posts;
begin
  select * into post from public.posts where id = new.post_id;
  if tg_op = 'INSERT' then
    perform private.throttle('comment', 200, interval '1 day');
    if new.parent_id is not null then
      select c.author into answered from public.comments c where c.id = new.parent_id;
      if private.can_see_post(post, answered) then
        perform private.notify(answered, 'replies', 'comment.reply', new.author, post.id, '/app/posts/' || post.id);
      end if;
    end if;
    if post.author is distinct from answered then
      perform private.notify(post.author, 'replies', 'post.comment', new.author, post.id, '/app/posts/' || post.id);
    end if;
  end if;
  for target in select p.member_id from public.profiles p where p.handle = any (private.mentioned(new.body))
  loop
    if private.can_see_post(post, target) and target <> new.author then
      insert into public.mentions (comment_id, member_id, author) values (new.id, target, new.author)
      on conflict do nothing;
      if found then
        perform private.notify(target, 'mentions', 'comment.mention', new.author, post.id, '/app/posts/' || post.id);
      end if;
    end if;
  end loop;
  return null;
end $$;
create function private.comment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (select 1 from public.comments c
    where c.id = new.parent_id and c.post_id = new.post_id and c.parent_id is null) then
    raise exception 'That reply isn''t available' using errcode = 'P0002';
  end if;
  return new;
end $$;
create trigger guard before insert on public.comments for each row execute function private.comment_guard();
create trigger written after insert or update of body on public.comments
  for each row execute function private.comment_written();

create function private.message_sent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  update public.conversation_members set archived = false where conversation_id = new.conversation_id;
  return null;
end $$;
create trigger sent after insert on public.messages for each row execute function private.message_sent();

create function private.gathering_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare guest uuid; kind text;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then kind := 'gathering.cancelled';
  elsif new.starts_at <> old.starts_at or new.ends_at <> old.ends_at or new.area <> old.area then kind := 'gathering.updated';
  else return null; end if;
  for guest in select member_id from public.gathering_guests where gathering_id = new.id and state in ('attending', 'invited', 'requested')
  loop
    perform private.notify(guest, 'gatherings', kind, new.host, new.id, '/app/gatherings/' || new.id);
  end loop;
  return null;
end $$;
create trigger changed after update on public.gatherings for each row execute function private.gathering_changed();

create function private.gathering_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.throttle('gathering', 10, interval '1 day');
  insert into public.gathering_details (gathering_id) values (new.id) on conflict do nothing;
  if exists (select 1 from unnest(new.communities) c where c not in (select slug from public.communities)) then
    raise exception 'Unknown community' using errcode = '22023';
  end if;
  return null;
end $$;
create trigger created after insert on public.gatherings for each row execute function private.gathering_created();

-- API functions (callable by members through PostgREST /rpc) ------------------------------------

-- What a handle is to a member (or to someone about to become one, with a null uid).
create function private.handle_state(candidate text, uid uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare h text := lower(ltrim(btrim(candidate), '@')); holder int; owner uuid;
begin
  if h !~ '^[a-z0-9_.]{1,30}$' then return 'format'; end if;
  if h ~ '^[.]' or h ~ '[.]$' or strpos(h, '..') > 0 then return 'periods'; end if;
  select member_id into owner from public.profiles where handle = h;
  if owner = uid then return 'yours'; end if;
  if owner is not null then return 'taken'; end if;
  select member_number into holder from admin.reserved_handles where handle = h;
  if found and holder is distinct from (select number from public.members where id = uid) then return 'reserved'; end if;
  return 'available';
end $$;

-- Volatile, not stable: the rate limit writes, and PostgREST runs stable functions read-only.
create function public.handle_available(candidate text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.may_edit() then return 'unavailable'; end if;
  perform private.throttle('handle_check', 120, interval '10 minutes');
  return private.handle_state(candidate, auth.uid());
end $$;

create function public.request_connection(target uuid, message text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); c public.connections;
begin
  if not private.visible(me, target) or me = target then
    raise exception 'That member isn''t available' using errcode = '42501';
  end if;
  perform private.throttle('connection', 30, interval '1 day');
  select * into c from public.connections where least(requester, addressee) = least(me, target)
    and greatest(requester, addressee) = greatest(me, target) for update;
  if not found then
    insert into public.connections (requester, addressee, note) values (me, target, left(coalesce(message, ''), 300));
    perform private.notify(target, 'connections', 'connection.request', me, me, '/app/network/requests');
    return 'pending';
  end if;
  if c.status = 'accepted' then return 'accepted'; end if;
  if c.status = 'pending' and c.addressee = me then
    update public.connections set status = 'accepted', responded_at = now() where id = c.id;
    perform private.notify(target, 'connections', 'connection.accepted', me, me, '/app/people/' || coalesce((select p.handle from public.profiles p where p.member_id = me), ''));
    return 'accepted';
  end if;
  if c.status = 'pending' then return 'pending'; end if;
  -- Declined: the requester can ask again after 30 days; the decliner can ask whenever they like.
  if c.addressee = me or c.responded_at < now() - interval '30 days' then
    update public.connections set requester = me, addressee = target, status = 'pending',
      note = left(coalesce(message, ''), 300), created_at = now(), responded_at = null where id = c.id;
    perform private.notify(target, 'connections', 'connection.request', me, me, '/app/network/requests');
  end if;
  return 'pending';
end $$;

create function public.respond_connection(requester_id uuid, accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.connections set status = case when accept then 'accepted' else 'declined' end, responded_at = now()
    where requester = requester_id and addressee = me and status = 'pending';
  if not found then raise exception 'No such request' using errcode = 'P0002'; end if;
  if accept then
    perform private.notify(requester_id, 'connections', 'connection.accepted', me, me, '/app/people/' || coalesce((select p.handle from public.profiles p where p.member_id = me), ''));
  end if;
  return case when accept then 'accepted' else 'declined' end;
end $$;

create function public.remove_connection(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  delete from public.connections where least(requester, addressee) = least(me, other)
    and greatest(requester, addressee) = greatest(me, other)
    and (status = 'accepted' or (status = 'pending' and requester = me));
end $$;

create function public.block_member(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  if target = me or not exists (select 1 from public.members where id = target) then
    raise exception 'No such member' using errcode = 'P0002';
  end if;
  insert into public.blocks (blocker, blocked) values (me, target) on conflict do nothing;
  delete from public.connections where least(requester, addressee) = least(me, target)
    and greatest(requester, addressee) = greatest(me, target);
  update public.conversation_members cm set state = 'declined'
    from public.conversations c
    where c.id = cm.conversation_id and cm.member_id = me and cm.state = 'request_in'
      and c.member_low = least(me, target) and c.member_high = greatest(me, target);
  update public.gathering_guests gg set state = 'removed', updated_at = now()
    from public.gatherings g
    where g.id = gg.gathering_id and g.host = me and gg.member_id = target and gg.state in ('invited', 'requested');
end $$;

create function public.unblock_member(target uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.blocks where blocker = auth.uid() and blocked = target
$$;

-- The members this member has blocked, by name: only their own list.
create function public.my_blocks() returns table (member_id uuid, full_name text, handle text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.blocked, p.full_name, p.handle, b.created_at from public.blocks b
  join public.profiles p on p.member_id = b.blocked
  where b.blocker = auth.uid() order by b.created_at desc
$$;

create function public.report(kind text, target uuid, reason text, note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); subject uuid; excerpt text := ''; rid uuid;
begin
  perform private.throttle('report', 20, interval '1 day');
  case kind
    when 'member' then
      if not exists (select 1 from public.members where members.id = target) then raise exception 'Not found' using errcode = 'P0002'; end if;
      subject := target;
    when 'post' then
      select p.author, p.body into subject, excerpt from public.posts p where p.id = target and private.can_see_post(p, me);
    when 'comment' then
      select c.author, c.body into subject, excerpt from public.comments c
        where c.id = target and private.post_visible(c.post_id, me);
    when 'message' then
      -- Only a message the reporter was able to read, copied now with their consent.
      select m.sender, m.body into subject, excerpt from public.messages m
        where m.id = target and m.deleted_at is null and m.sender <> me
          and private.conversation_state(m.conversation_id, me) is not null;
    when 'gathering' then
      select g.host, g.title || E'\n' || g.summary into subject, excerpt from public.gatherings g
        where g.id = target and private.can_see_gathering(g, me);
    else raise exception 'Unknown kind' using errcode = '22023';
  end case;
  if subject is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  insert into public.reports (reporter, subject, kind, target_id, reason, note, excerpt)
    values (me, subject, kind, target, reason, left(coalesce(note, ''), 1000), left(coalesce(excerpt, ''), 4000))
    returning reports.id into rid;
  return rid;
end $$;

-- Messaging --------------------------------------------------------------------------------------

create function public.send_message(conversation uuid, body text, client uuid, media text default null) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); state text; other uuid; msg public.messages;
begin
  select * into msg from public.messages m where m.sender = me and m.client_id = client;
  if found then return msg; end if;
  perform private.require_feature('messaging');
  state := private.conversation_state(conversation, me);
  other := private.other_member(conversation, me);
  if state is null or not private.is_active(other) then
    raise exception 'You can''t write here' using errcode = '42501';
  end if;
  if state = 'request_out' and exists (select 1 from public.messages m where m.conversation_id = conversation) then
    raise exception 'Your request is waiting for a reply' using errcode = '42501';
  end if;
  -- A photo only once the other member has agreed to talk.
  if state = 'request_out' and media is not null then
    raise exception 'You can send photos once they accept' using errcode = '42501';
  end if;
  if state not in ('active', 'request_out') then
    raise exception 'Accept the request to reply' using errcode = '42501';
  end if;
  if exists (select 1 from public.conversation_members cm where cm.conversation_id = conversation
    and cm.member_id = other and cm.state = 'declined') then
    raise exception 'You can''t write here' using errcode = '42501';
  end if;
  perform private.throttle('message', 60, interval '1 minute');
  insert into public.messages (conversation_id, sender, body, client_id, media_path)
    values (conversation, me, btrim(coalesce(body, '')), client, media) returning * into msg;
  update public.conversation_members set last_read_at = msg.created_at
    where conversation_id = conversation and member_id = me;
  return msg;
end $$;

-- Opens (or finds) the direct conversation with another member and sends the first message.
-- Connections write directly. Otherwise, if the other member accepts requests and the two share a
-- community or a gathering, the first message arrives as a request.
create function public.start_conversation(target uuid, body text, client uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); cid uuid; audience text;
begin
  perform private.require_feature('messaging');
  if not private.visible(me, target) or me = target then
    raise exception 'That member isn''t available' using errcode = '42501';
  end if;
  select c.id into cid from public.conversations c
    where c.member_low = least(me, target) and c.member_high = greatest(me, target);
  if cid is null then
    if private.connected(me, target) then
      insert into public.conversations (member_low, member_high) values (least(me, target), greatest(me, target))
        returning id into cid;
      insert into public.conversation_members (conversation_id, member_id, state)
        values (cid, me, 'active'), (cid, target, 'active');
    else
      select coalesce((select s.message_audience from public.member_settings s where s.member_id = target), 'connections')
        into audience;
      if audience <> 'requests' or not private.share_ground(me, target) then
        raise exception 'Connect first to write to this member' using errcode = '42501';
      end if;
      perform private.throttle('message_request', 10, interval '1 day');
      insert into public.conversations (member_low, member_high) values (least(me, target), greatest(me, target))
        returning id into cid;
      insert into public.conversation_members (conversation_id, member_id, state)
        values (cid, me, 'request_out'), (cid, target, 'request_in');
      perform private.notify(target, 'messages', 'message.request', me, cid, '/app/messages/' || cid);
    end if;
  elsif private.connected(me, target) then
    -- Connected since the request: open it up for both.
    update public.conversation_members set state = 'active'
      where conversation_id = cid and state in ('request_in', 'request_out');
  end if;
  perform public.send_message(cid, body, client);
  return cid;
end $$;

create function public.respond_request(conversation uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.conversation_members set state = case when accept then 'active' else 'declined' end
    where conversation_id = conversation and member_id = me and state = 'request_in';
  if not found then raise exception 'No such request' using errcode = 'P0002'; end if;
  if accept then
    update public.conversation_members set state = 'active'
      where conversation_id = conversation and member_id <> me and state = 'request_out';
  end if;
end $$;

create function public.edit_message(message uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.messages m set body = btrim(edit_message.body), edited_at = now()
    where m.id = message and m.sender = me and m.deleted_at is null
      and private.conversation_state(m.conversation_id, me) in ('active', 'request_out');
  if not found then raise exception 'You can only edit your own messages' using errcode = '42501'; end if;
end $$;

create function public.delete_message(message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.messages m set body = '', media_path = null, deleted_at = now()
    where m.id = message and m.sender = me and m.deleted_at is null;
  if not found then raise exception 'You can only delete your own messages' using errcode = '42501'; end if;
end $$;

create function public.mark_read(conversation uuid) returns void
language sql security definer set search_path = '' as $$
  update public.conversation_members set last_read_at = clock_timestamp()
  where conversation_id = conversation and member_id = auth.uid() and state = 'active'
$$;

-- The inbox: one row per conversation, with the other member, the latest readable message and
-- the number of unread messages. Runs as the caller, so every table's policies apply.
create function public.inbox() returns table (
  conversation_id uuid, other uuid, state text, archived boolean, muted boolean, last_message_at timestamptz,
  last_body text, last_photo boolean, last_sender uuid, last_deleted boolean, unread int, other_last_read_at timestamptz
) language sql stable security invoker set search_path = '' as $$
  select c.id, case when c.member_low = auth.uid() then c.member_high else c.member_low end,
    me.state, me.archived, me.muted, c.last_message_at, l.body, l.media_path is not null, l.sender, l.deleted_at is not null,
    (select count(*)::int from public.messages m where m.conversation_id = c.id and m.sender <> auth.uid()
      and m.created_at > me.last_read_at and m.deleted_at is null),
    them.last_read_at
  from public.conversations c
  join public.conversation_members me on me.conversation_id = c.id and me.member_id = auth.uid()
  left join public.conversation_members them on them.conversation_id = c.id and them.member_id <> auth.uid()
  left join lateral (select m.body, m.media_path, m.sender, m.deleted_at from public.messages m
    where m.conversation_id = c.id order by m.created_at desc limit 1) l on true
  where me.state <> 'declined'
  order by c.last_message_at desc
$$;

create function public.unread_messages() returns int
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(unread), 0)::int from public.inbox() where state = 'active' and not muted
$$;

-- Gatherings -------------------------------------------------------------------------------------

create function public.gathering_places(gathering uuid) returns int
language sql stable security definer set search_path = '' as $$
  select g.capacity - (select count(*)::int from public.gathering_guests gg
    where gg.gathering_id = g.id and gg.state = 'attending')
  from public.gatherings g where g.id = gathering and private.can_see_gathering(g, auth.uid())
$$;

create function private.seat(gid uuid, guest uuid, inviter uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare g public.gatherings;
begin
  select * into g from public.gatherings where id = gid for update;
  if (select count(*) from public.gathering_guests where gathering_id = gid and state = 'attending') >= g.capacity then
    raise exception 'This gathering is full' using errcode = 'P0001';
  end if;
  insert into public.gathering_guests (gathering_id, member_id, state, invited_by)
    values (gid, guest, 'attending', inviter)
  on conflict (gathering_id, member_id) do update set state = 'attending', updated_at = now();
  return 'attending';
end $$;

create function public.invite_to_gathering(gathering uuid, guests uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); g public.gatherings; guest uuid; n int := 0;
begin
  perform private.require_feature('gatherings');
  select * into g from public.gatherings where id = gathering and host = me and status = 'published' and ends_at > now();
  if not found then raise exception 'Only the host can invite' using errcode = '42501'; end if;
  if cardinality(guests) > 50 then raise exception 'Invite at most 50 at a time' using errcode = '22023'; end if;
  perform private.throttle('invite', 200, interval '1 day');
  foreach guest in array guests loop
    continue when guest = me or not private.visible(me, guest);
    insert into public.gathering_guests (gathering_id, member_id, state, invited_by)
      values (gathering, guest, 'invited', me)
    on conflict (gathering_id, member_id) do update set state = 'invited', invited_by = me, updated_at = now()
      where public.gathering_guests.state in ('declined', 'left', 'requested');
    if found then
      n := n + 1;
      perform private.notify(guest, 'gatherings', 'gathering.invited', me, gathering, '/app/gatherings/' || gathering);
    end if;
  end loop;
  return n;
end $$;

create function public.join_gathering(gathering uuid, note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); g public.gatherings; prior text;
begin
  perform private.require_feature('gatherings');
  select * into g from public.gatherings where id = gathering;
  if not found or not private.can_see_gathering(g, me) or g.host = me then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if g.status <> 'published' or g.ends_at < now() then raise exception 'This gathering is closed' using errcode = 'P0001'; end if;
  select state into prior from public.gathering_guests where gathering_id = gathering and member_id = me;
  if prior = 'removed' then raise exception 'Not found' using errcode = 'P0002'; end if;
  if prior = 'attending' then return 'attending'; end if;
  if prior = 'invited' or g.approval = 'direct' then
    perform private.seat(gathering, me, null);
    perform private.notify(g.host, 'gatherings', 'gathering.joined', me, gathering, '/app/gatherings/' || gathering);
    return 'attending';
  end if;
  perform private.throttle('join_request', 30, interval '1 day');
  insert into public.gathering_guests (gathering_id, member_id, state, note)
    values (gathering, me, 'requested', left(coalesce(note, ''), 300))
  on conflict (gathering_id, member_id) do update set state = 'requested', note = excluded.note, updated_at = now();
  perform private.notify(g.host, 'gatherings', 'gathering.request', me, gathering, '/app/gatherings/' || gathering);
  return 'requested';
end $$;

create function public.decline_gathering(gathering uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.gathering_guests set state = case when state = 'attending' then 'left' else 'declined' end,
    updated_at = now()
    where gathering_id = gathering and member_id = me and state in ('invited', 'requested', 'attending');
end $$;

create function public.answer_join_request(gathering uuid, guest uuid, accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  if not exists (select 1 from public.gatherings where id = gathering and host = me and status = 'published') then
    raise exception 'Only the host can answer' using errcode = '42501';
  end if;
  if not exists (select 1 from public.gathering_guests where gathering_id = gathering and member_id = guest
    and state = 'requested') then
    raise exception 'No such request' using errcode = 'P0002';
  end if;
  if accept then
    perform private.seat(gathering, guest, me);
    perform private.notify(guest, 'gatherings', 'gathering.accepted', me, gathering, '/app/gatherings/' || gathering);
    return 'attending';
  end if;
  update public.gathering_guests set state = 'declined', updated_at = now()
    where gathering_id = gathering and member_id = guest;
  return 'declined';
end $$;

create function public.remove_guest(gathering uuid, guest uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.gathering_guests gg set state = 'removed', updated_at = now()
    from public.gatherings g where g.id = gg.gathering_id and g.id = gathering and g.host = me and gg.member_id = guest;
end $$;

create function public.cancel_gathering(gathering uuid, note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.gatherings set status = 'cancelled', cancelled_at = now(), cancel_note = left(coalesce(note, ''), 500)
    where id = gathering and host = me and status <> 'cancelled';
  if not found then raise exception 'Only the host can cancel' using errcode = '42501'; end if;
end $$;

-- Concierge (member side) ------------------------------------------------------------------------

create function private.concierge_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.throttle('concierge', 10, interval '1 day');
  return null;
end $$;
create trigger created after insert on public.concierge_requests
  for each row execute function private.concierge_created();

create function public.concierge_reply(request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  perform private.require_feature('concierge');
  if not exists (select 1 from public.concierge_requests where id = request and member_id = me
    and status not in ('completed', 'cancelled')) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  perform private.throttle('concierge_message', 60, interval '1 hour');
  insert into public.concierge_messages (request_id, from_member, body) values (request, true, btrim(body));
  update public.concierge_requests set status = case when status = 'awaiting_member' then 'under_review' else status end
    where id = request;
end $$;

create function public.cancel_concierge_request(request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active();
begin
  update public.concierge_requests set status = 'cancelled'
    where id = request and member_id = me and status not in ('completed', 'cancelled');
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  update public.concierge_proposals set status = 'withdrawn' where request_id = request and status = 'proposed';
end $$;

create function public.respond_proposal(proposal uuid, accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_active(); p public.concierge_proposals; r public.concierge_requests; plan uuid;
begin
  perform private.require_feature('concierge');
  select * into p from public.concierge_proposals where id = proposal and status = 'proposed' for update;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  select * into r from public.concierge_requests where id = p.request_id and member_id = me;
  if not found or r.status in ('completed', 'cancelled') then raise exception 'Not found' using errcode = 'P0002'; end if;
  update public.concierge_proposals set status = case when accept then 'accepted' else 'declined' end,
    responded_at = now() where id = proposal;
  if accept then
    update public.concierge_proposals set status = 'withdrawn' where request_id = r.id and id <> proposal and status = 'proposed';
    update public.concierge_requests set status = 'confirmed' where id = r.id;
    insert into public.plans (member_id, kind, title, details, location, starts_at, ends_at, status, concierge_request_id)
      values (me, case r.category when 'dining' then 'dining' when 'stays' then 'stay' when 'chauffeur' then 'transport'
        when 'aviation' then 'charter' when 'experiences' then 'experience' else 'arrangement' end,
        p.title, p.details, p.location, p.starts_at, p.ends_at, 'confirmed', r.id)
      returning id into plan;
    return plan;
  end if;
  update public.concierge_requests set status = 'under_review' where id = r.id;
  return null;
end $$;

-- Grants: nothing for anon; authenticated gets only what the policies above are written for. -----

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

grant select on public.communities, public.interests, public.people to authenticated;
-- A member's own row, without what is only for staff: their group, the test mark and the application.
grant select (id, number, status, onboarding_step, designation, invited_at, joined_at, status_changed_at)
  on public.members to authenticated;
grant select on public.profiles to authenticated;
grant update (first_name, last_name, preferred_name, pronouns, headline, company, industry, city, region, country,
  country_code, bio, currently, looking_for, communities, interests, specialties, open_to, links, avatar_path, handle, visibility, show_currently, show_communities,
  show_interests, show_open_to, show_gatherings, show_links) on public.profiles to authenticated;
grant select on public.member_settings to authenticated;
grant update (message_audience, notify_connections, notify_messages, notify_mentions, notify_replies, notify_gatherings,
  notify_concierge, notify_announcements, email_updates, welcomed_at, preview, push)
  on public.member_settings to authenticated;
grant select on public.connections, public.blocks, public.reports to authenticated;
grant select on public.gatherings to authenticated;
grant insert (title, summary, category, visibility, communities, approval, status, starts_at, ends_at, capacity, area)
  on public.gatherings to authenticated;
grant update (title, summary, category, visibility, communities, approval, status, starts_at, ends_at, capacity, area)
  on public.gatherings to authenticated;
grant select, update (place, arrangements) on public.gathering_details to authenticated;
grant select on public.gathering_guests to authenticated;
grant select, delete on public.posts to authenticated;
grant insert (body, audience, gathering_id, media), update (body, audience) on public.posts to authenticated;
grant select, delete on public.comments to authenticated;
grant insert (post_id, parent_id, body), update (body) on public.comments to authenticated;
grant select, delete on public.post_reactions to authenticated;
grant insert (post_id, emoji), update (emoji) on public.post_reactions to authenticated;
grant select, delete, insert (post_id) on public.saved_posts to authenticated;
grant select on public.mentions to authenticated;
grant select on public.conversations, public.messages to authenticated;
grant select, update (archived, muted) on public.conversation_members to authenticated;
grant select, delete, update (read_at) on public.notifications to authenticated;
grant select, delete, insert (endpoint, p256dh, auth) on public.push_subscriptions to authenticated;
grant select on public.concierge_requests, public.concierge_messages, public.concierge_proposals to authenticated;
grant insert (category, title, details, city, preferred_date, preferred_time, party_size)
  on public.concierge_requests to authenticated;
grant select, delete on public.plans, public.itinerary_items to authenticated;
grant insert (kind, title, details, location, starts_at, ends_at, status),
  update (kind, title, details, location, starts_at, ends_at, status) on public.plans to authenticated;
grant insert (plan_id, position, starts_at, title, details, location),
  update (position, starts_at, title, details, location) on public.itinerary_items to authenticated;

grant execute on function public.handle_available(text),
  public.request_connection(uuid, text), public.respond_connection(uuid, boolean), public.remove_connection(uuid),
  public.block_member(uuid), public.unblock_member(uuid), public.my_blocks(), public.report(text, uuid, text, text),
  public.send_message(uuid, text, uuid, text), public.start_conversation(uuid, text, uuid),
  public.respond_request(uuid, boolean), public.edit_message(uuid, text), public.delete_message(uuid),
  public.mark_read(uuid), public.inbox(), public.unread_messages(), public.gathering_places(uuid),
  public.invite_to_gathering(uuid, uuid[]), public.join_gathering(uuid, text), public.decline_gathering(uuid),
  public.answer_join_request(uuid, uuid, boolean), public.remove_guest(uuid, uuid),
  public.cancel_gathering(uuid, text), public.concierge_reply(uuid, text),
  public.cancel_concierge_request(uuid), public.respond_proposal(uuid, boolean)
  to authenticated;

-- Realtime: members receive inserts and updates they are allowed to select.
alter publication supabase_realtime add table public.messages, public.conversation_members, public.notifications;

commit;
