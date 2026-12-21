-- Disposable local Supabase stack only (supabase start, then supabase db reset). Fails if this deployment was already set.
insert into intake.deployment(environment) values ('development');
alter role circles_web password :'test_password';
alter role circles_backup password :'test_password';
create table intake.test_fixture(id integer);
-- The fictional reviewer becomes the founder through the same administrative step production uses.
select admin.bootstrap_founder('reviewer@example.invalid', 'Joris Example');
