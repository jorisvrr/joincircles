begin;
create function intake.matches_environment(env text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from intake.deployment where environment=env)
$$;
revoke all on function intake.matches_environment(text) from public;
grant execute on function intake.matches_environment(text) to circles_web;
commit;
