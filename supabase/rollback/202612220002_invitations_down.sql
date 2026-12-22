-- Undoes 202612220002_invitations.sql, for use only if invitation links must be taken back out.
--
-- Run it after the previous code is live again (Vercel, Instant Rollback): that code doesn't use what
-- this removes. Everyone who already became a member through a link stays a member, with everything
-- they have; only the invitation records go, with links nobody has used yet. Records of invitations
-- accepted or refused in the security log are kept, under the names the earlier code knows.
-- One transaction: it applies completely or not at all.
begin;

drop function admin.make_invitation(text, uuid, text, text, text, text, int, jsonb), admin.renew_invitation(uuid, text, int),
  admin.revoke_invitation(uuid), admin.invitation_sent(uuid, boolean), admin.invitation_email_event(uuid, text),
  admin.invitation_for(uuid), admin.invitation_view(text), admin.invitation_code(text, text, text),
  admin.invitation_verify(text, text, text), admin.invitation_redeem(text, text, text, uuid, text),
  admin.invitation_blocked(text), admin.invitation_days(int);

-- The list and the clean-up as they were.
create or replace function admin.invitations() returns jsonb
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
end $$;

drop function admin.invitation_state(admin.invitations);
drop table admin.invitation_claims, admin.invitations;

update admin.auth_events set kind = 'code.used' where kind = 'invitation.accepted';
update admin.auth_events set kind = 'code.refused' where kind = 'invitation.refused';
alter table admin.auth_events drop constraint auth_events_kind_check,
  add constraint auth_events_kind_check check (kind in ('signin', 'signin.refused', 'signin.limited', 'code.refused', 'code.used',
    'password.requested', 'password.changed', 'signout.everywhere', 'data.exported', 'account.deleted'));

revoke all on function admin.invitations(), admin.expire() from public, anon, authenticated;
grant execute on function admin.invitations(), admin.expire() to circles_web;

commit;
