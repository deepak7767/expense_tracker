-- Minimal stand-ins for Supabase so supabase-schema.sql can be tested on plain Postgres.
-- Not for production. Used only by supabase/tests/run-habits-tests.sh.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text default 'user@test', raw_user_meta_data jsonb);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table if not exists public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null
);
alter table public.members enable row level security;
drop policy if exists "stub members self" on public.members;
create policy "stub members self" on public.members for select to authenticated using (id = auth.uid());
grant usage on schema public, auth to authenticated;
grant execute on function auth.uid() to authenticated;
grant select on public.members to authenticated;
