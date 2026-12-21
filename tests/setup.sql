-- Disposable development database only. Fails if this deployment was already set.
insert into intake.deployment(environment) values ('development');
insert into intake.admins values ('22222222-2222-4222-8222-222222222222');
alter role circles_web password :'test_password';
alter role circles_backup password :'test_password';
create table intake.test_fixture(id integer);
