-- Tests for the habits section of supabase-schema.sql. Run through run-habits-tests.sh (needs stubs.sql first).
\set ON_ERROR_STOP on
\set QUIET on

-- Four people: a (owner), b (partner), c (friend), d (stranger)
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d')
on conflict do nothing;
insert into public.members (id, name) values
  ('00000000-0000-0000-0000-00000000000a', 'Aarav'), ('00000000-0000-0000-0000-00000000000b', 'Bela'),
  ('00000000-0000-0000-0000-00000000000c', 'Chetan'), ('00000000-0000-0000-0000-00000000000d', 'Dia')
on conflict do nothing;

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.fails(sql text, expected text default null) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when others then
  return expected is null or sqlerrm ilike '%' || expected || '%' or sqlstate = expected;
end $$;
create or replace function pg_temp.expect(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok   %', label;
end $$;

\set a '''00000000-0000-0000-0000-00000000000a'''
\set b '''00000000-0000-0000-0000-00000000000b'''
\set c '''00000000-0000-0000-0000-00000000000c'''
\set d '''00000000-0000-0000-0000-00000000000d'''

-- Groups ----------------------------------------------------------------------------
select pg_temp.as_user(:a);
insert into habit_groups (name) values ('Two person group'), ('Gym gang'), ('Solo streak');
select set_config('t.duo', (select id::text from habit_groups where name = 'Two person group'), false);
select set_config('t.gang', (select id::text from habit_groups where name = 'Gym gang'), false);
select set_config('t.solo_group', (select id::text from habit_groups where name = 'Solo streak'), false);
select pg_temp.expect(pg_temp.fails($q$insert into habit_groups (name, kind) values ('Couple', 'couple')$q$, '23514'), 'couple group type is no longer available');
select pg_temp.expect((select count(*) from habit_group_members where group_id = current_setting('t.duo')::uuid) = 1, 'creator is auto-added to their group');
insert into habit_group_invites (group_id) values
  (current_setting('t.duo')::uuid), (current_setting('t.gang')::uuid), (current_setting('t.solo_group')::uuid);
select set_config('t.duo_invite', (select token::text from habit_group_invites where group_id = current_setting('t.duo')::uuid), false);
select set_config('t.gang_invite', (select token::text from habit_group_invites where group_id = current_setting('t.gang')::uuid), false);
select set_config('t.solo_invite', (select token::text from habit_group_invites where group_id = current_setting('t.solo_group')::uuid), false);
select pg_temp.expect((select expires_at = created_at + interval '24 hours' from habit_group_invites where token = current_setting('t.duo_invite')::uuid), 'group links expire after 24 hours');
select pg_temp.expect(pg_temp.fails(format('insert into habit_group_invites (group_id) values (%L)', current_setting('t.solo_group')), 'row-level security'), 'only the owner can create a group link');
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_group_members (group_id, member_id) values (%L, %L)$q$, current_setting('t.gang'), :c)), 'cannot insert group members directly');
select pg_temp.as_user(:b);
select accept_habit_group_invite(current_setting('t.duo_invite')::uuid);
select accept_habit_group_invite(current_setting('t.gang_invite')::uuid);
select pg_temp.expect((select count(*) from habit_group_members where group_id = current_setting('t.duo')::uuid) = 2, 'a two-person group is joined through its link');
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_group_invites (group_id) values (%L)$q$, current_setting('t.gang')), 'row-level security'), 'non-owner cannot create group links');
select pg_temp.as_user(:c);
select accept_habit_group_invite(current_setting('t.gang_invite')::uuid);
select pg_temp.as_user(:d);
select pg_temp.expect((select count(*) from habit_groups) = 0 and (select count(*) from habit_network_names()) = 1, 'stranger sees no groups and only themselves');
select accept_habit_group_invite(current_setting('t.solo_invite')::uuid);
select pg_temp.expect(not exists (
  select 1 from member_connections
  where member_one = least(:a, :d) and member_two = greatest(:a, :d)
), 'joining a group does not create a general People connection');
select pg_temp.expect((select count(*) from habit_network_names()) = 2, 'group invite exposes names only within the joined group');
select pg_temp.as_user(:a);
insert into habit_group_invites (group_id) values (current_setting('t.solo_group')::uuid);
select set_config('t.revoked_invite', (select token::text from habit_group_invites where group_id = current_setting('t.solo_group')::uuid order by created_at desc limit 1), false);
select revoke_habit_group_invite(current_setting('t.revoked_invite')::uuid);
select pg_temp.as_user(:c);
select pg_temp.expect(pg_temp.fails(format('select accept_habit_group_invite(%L)', current_setting('t.revoked_invite')), 'revoked'), 'revoked group links cannot be accepted');
select pg_temp.as_user(:a);
select pg_temp.expect((select count(*) from habit_network_names()) = 4, 'group members can see each other''s names across their groups');
select pg_temp.expect((select count(*) from members) = 1, 'other member names are not exposed through the members table');

-- Habits and logging ------------------------------------------------------------------
select pg_temp.as_user(:a);
insert into habits (title, kind, target, unit, group_id) values ('Steps', 'number', 8000, 'steps', current_setting('t.gang')::uuid);
insert into habits (title, kind, group_id) values ('Morning walk', 'check', current_setting('t.duo')::uuid);
insert into habits (title, kind, group_id) values ('Meditate', 'check', current_setting('t.solo_group')::uuid);
select set_config('t.steps', (select id::text from habits where title = 'Steps'), false);
select set_config('t.solo', (select id::text from habits where title = 'Meditate'), false);
select set_config('t.date', (select id::text from habits where title = 'Morning walk'), false);
insert into habits (title, kind, target, unit) values ('Water', 'number', 8, 'glasses');
select set_config('t.water', (select id::text from habits where title = 'Water'), false);
insert into habit_logs (habit_id, log_date, value) values (current_setting('t.water')::uuid, current_date, 8);
select pg_temp.expect((select current_streak = 1 and today_value = 8 from habit_stats_all(current_date) where habit_id = current_setting('t.water')::uuid), 'personal number habit: meeting the target starts a streak');
select pg_temp.as_user(:b);
select pg_temp.expect((select count(*) from habits where id = current_setting('t.water')::uuid) = 0 and (select count(*) from habit_logs where habit_id = current_setting('t.water')::uuid) = 0, 'personal habit is invisible to others');
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_logs (habit_id, log_date, value) values (%L, current_date, 1)$q$, current_setting('t.water'))), 'cannot log on someone else''s personal habit');
select pg_temp.as_user(:a);
delete from habits where id = current_setting('t.water')::uuid;
select pg_temp.expect(pg_temp.fails(format($q$insert into habits (title, kind, target, group_id) values ('Bad', 'check', 5, %L)$q$, current_setting('t.duo'))), 'yes/no habit must have target 1');

select pg_temp.as_user(:b);
select pg_temp.expect((select count(*) from habits) = 2, 'partner sees only habits in their groups');
insert into habit_logs (habit_id, log_date, value) values (current_setting('t.steps')::uuid, current_date, 9000);
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_logs (habit_id, member_id, log_date, value) values (%L, %L, current_date, 1)$q$, current_setting('t.steps'), :a)), 'cannot log on behalf of someone else');
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_logs (habit_id, log_date, value) values (%L, current_date, 1)$q$, current_setting('t.solo'))), 'cannot log on a habit outside their groups');
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_logs (habit_id, log_date, value) values (%L, current_date - 10, 9000)$q$, current_setting('t.steps'))), 'cannot back-date more than 7 days');
select pg_temp.expect(pg_temp.fails(format($q$insert into habit_logs (habit_id, log_date, value) values (%L, current_date + 5, 9000)$q$, current_setting('t.steps'))), 'cannot log in the future');
select pg_temp.expect(pg_temp.fails(format($q$update habits set title = 'Hacked' where id = %L$q$, current_setting('t.steps'))) = false, 'update by non-owner silently affects nothing');
select pg_temp.expect((select title from habits where id = current_setting('t.steps')::uuid) = 'Steps', 'non-owner cannot rename a habit');
delete from habits where id = current_setting('t.steps')::uuid;
select pg_temp.expect((select count(*) from habits where id = current_setting('t.steps')::uuid) = 1, 'non-owner cannot delete a habit');

select pg_temp.as_user(:a);
select pg_temp.expect((select value from habit_logs where member_id = :b and habit_id = current_setting('t.steps')::uuid) = 9000, 'owner sees partner''s log in a shared habit');
select pg_temp.expect(pg_temp.fails(format($q$update habits set kind = 'check', target = 1 where id = %L$q$, current_setting('t.steps')), 'cannot be changed'), 'habit type cannot be changed');

select pg_temp.as_user(:c);
select pg_temp.expect((select count(*) from habit_logs where habit_id = current_setting('t.date')::uuid) = 0 and (select count(*) from habits) = 1, 'person outside the two-person group sees only their group habit');
select pg_temp.as_user(:d);
select pg_temp.expect((select count(*) from habits) = 1 and (select count(*) from habits where id = current_setting('t.solo')::uuid) = 1 and (select count(*) from habit_logs) = 0, 'group invite exposes only that group''s habits and logs');

-- Streak maths: fixed dates, written as the superuser ---------------------------------------
select pg_temp.as_user(:a);
reset role;
delete from habit_logs;
-- Meditate: 8 straight done days 12-12..12-19, today (12-20) not logged yet -> alive streak of 8
insert into habit_logs (habit_id, member_id, log_date, value)
select current_setting('t.solo')::uuid, :a, d::date, 1 from generate_series('2026-12-12'::date, '2026-12-19'::date, '1 day') d;
-- Steps for a: done 12-01..12-03, gap, done 12-10, 12-11 (7999 = not done), today 12-20 done
insert into habit_logs (habit_id, member_id, log_date, value) values
  (current_setting('t.steps')::uuid, :a, '2026-12-01', 8000), (current_setting('t.steps')::uuid, :a, '2026-12-02', 8500),
  (current_setting('t.steps')::uuid, :a, '2026-12-03', 9000), (current_setting('t.steps')::uuid, :a, '2026-12-10', 8000),
  (current_setting('t.steps')::uuid, :a, '2026-12-11', 7999), (current_setting('t.steps')::uuid, :a, '2026-12-20', 12000);
-- Steps for b: done 12-18, 12-19 but nothing since -> alive on 12-20 (grace), dead on 12-21
insert into habit_logs (habit_id, member_id, log_date, value) values
  (current_setting('t.steps')::uuid, :b, '2026-12-18', 8000), (current_setting('t.steps')::uuid, :b, '2026-12-19', 8000);
-- Steps for c: done 12-15 only -> broken
insert into habit_logs (habit_id, member_id, log_date, value) values (current_setting('t.steps')::uuid, :c, '2026-12-15', 8000);

select pg_temp.as_user(:a);
create temp table s on commit preserve rows as select * from habit_stats_all('2026-12-20');
grant select on s to authenticated;
select pg_temp.expect((select current_streak from s where habit_id = current_setting('t.solo')::uuid and member_id = :a) = 8, 'streak stays alive until end of the next day (8)');
select pg_temp.expect((select best_streak from s where habit_id = current_setting('t.solo')::uuid and member_id = :a) = 8, 'best streak (8)');
select pg_temp.expect((select points from s where habit_id = current_setting('t.solo')::uuid and member_id = :a) = 90, 'points: 8 days x10 + 2 bonus days x5 = 90');
select pg_temp.expect((select current_streak from s where habit_id = current_setting('t.steps')::uuid and member_id = :a) = 1, 'numeric habit: today alone is a streak of 1');
select pg_temp.expect((select best_streak from s where habit_id = current_setting('t.steps')::uuid and member_id = :a) = 3, 'numeric habit: best streak is 3');
select pg_temp.expect((select total_done from s where habit_id = current_setting('t.steps')::uuid and member_id = :a) = 5, 'numeric habit: five done days');
select pg_temp.expect((select today_value from s where habit_id = current_setting('t.steps')::uuid and member_id = :a) = 12000, 'today value reported');
select pg_temp.expect((select total_value from s where habit_id = current_setting('t.steps')::uuid and member_id = :a) = 12000 + 8000 + 8500 + 9000 + 8000 + 7999, 'total measurable outcome sums every log');
select pg_temp.expect((select current_streak from s where habit_id = current_setting('t.steps')::uuid and member_id = :b) = 2, 'partner streak alive via grace day (2)');
select pg_temp.expect((select current_streak from s where habit_id = current_setting('t.steps')::uuid and member_id = :c) = 1, 'a gap still within 7 days keeps the streak waiting');

-- An explicit miss (value 0) today ends the current streak but keeps the best one
reset role;
insert into habit_logs (habit_id, member_id, log_date, value) values (current_setting('t.solo')::uuid, :a, '2026-12-20', 0);
select pg_temp.as_user(:a);
select pg_temp.expect((select current_streak = 9 and best_streak = 9 and total_done = 8 and points = 90 from habit_stats_all('2026-12-20') where habit_id = current_setting('t.solo')::uuid and member_id = :a), 'a missed day keeps the logging streak and earns nothing');
reset role;
delete from habit_logs where habit_id = current_setting('t.solo')::uuid and log_date = '2026-12-20';
select pg_temp.as_user(:a);
select pg_temp.expect((select best_streak from s where habit_id = current_setting('t.steps')::uuid and member_id = :c) = 1, 'broken streak still counts as best');
select pg_temp.expect((select count(*) from s where habit_id = current_setting('t.steps')::uuid) = 3, 'every group member has a row, even with no logs');
select pg_temp.expect((select current_streak = 2 and cardinality(missing_days) > 0 from habit_stats_all('2026-12-22') where habit_id = current_setting('t.steps')::uuid and member_id = :b), 'an unlogged day that can still be filled keeps the streak waiting');
select pg_temp.expect((select current_streak = 0 and missing_days = '{}' from habit_stats_all('2027-01-05') where habit_id = current_setting('t.steps')::uuid and member_id = :b), 'the streak breaks once the gap is too old to fill');
select pg_temp.expect((select done_7 from s where habit_id = current_setting('t.solo')::uuid and member_id = :a) = 6, 'last-7-days window includes today, so 6 of the 8 logged days fall inside it');
select pg_temp.as_user(:d);
select pg_temp.expect((select count(*) from habit_stats_all('2026-12-20')) = 1, 'group member gets stats only for their joined group');

-- Leaving, removing, deleting ----------------------------------------------------------------------
select pg_temp.as_user(:b);
select remove_habit_group_member(current_setting('t.gang')::uuid, :b);
select pg_temp.expect((select count(*) from habits where group_id = current_setting('t.gang')::uuid) = 0, 'member who left no longer sees group habits');
select pg_temp.as_user(:a);
select pg_temp.expect((select count(*) from habit_stats_all('2026-12-20') where habit_id = current_setting('t.steps')::uuid and member_id = :b) = 0, 'member who left drops off the leaderboard');
select pg_temp.expect(pg_temp.fails(format('select remove_habit_group_member(%L, %L)', current_setting('t.gang'), :a), 'owner cannot leave'), 'owner cannot leave their group');
select pg_temp.as_user(:c);
select pg_temp.expect(pg_temp.fails(format('select remove_habit_group_member(%L, %L)', current_setting('t.gang'), :a), 'owner'), 'member cannot remove the owner');
select pg_temp.expect(pg_temp.fails(format('select remove_habit_group_member(%L, %L)', current_setting('t.gang'), :c), 'only remove yourself') = false, 'member can remove themselves');
select pg_temp.as_user(:a);
select pg_temp.expect((select count(*) from habit_group_members where group_id = current_setting('t.gang')::uuid and member_id = :c) = 0, 'removed member leaves the group without touching general People connections');
delete from habit_groups where id = current_setting('t.gang')::uuid;
select pg_temp.expect((select count(*) from habits where title = 'Steps') = 0, 'deleting a group deletes its habits');

reset role;
\echo ALL HABITS TESTS PASSED
