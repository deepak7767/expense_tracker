-- Run in Supabase: SQL Editor > New query > paste all > Run
-- Safe to run more than once.

-- 1) Lookup tables ---------------------------------------------------------
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz default now()
);
create table if not exists banks (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz default now()
);

-- members = one row per signed-up user (filled automatically, see trigger below)
create table if not exists members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz default now()
);

-- 2) Expenses ---------------------------------------------------------------
create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  amount numeric(12,2) not null check (amount > 0),
  category_id uuid not null references categories(id),
  bank_id uuid not null references banks(id),
  paid_by uuid not null references members(id),
  spent_on date not null default current_date,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists expenses_spent_on_idx on expenses (spent_on desc);

-- 3) Auto-create a member row when someone signs up (email or Google) -------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.members (id, name)
  values (new.id, coalesce(
    nullif(new.raw_user_meta_data->>'display_name',''),
    nullif(new.raw_user_meta_data->>'full_name',''),
    nullif(new.raw_user_meta_data->>'name',''),
    split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill for accounts that already exist
insert into public.members (id, name)
select id, coalesce(nullif(raw_user_meta_data->>'display_name',''), nullif(raw_user_meta_data->>'full_name',''),
                    nullif(raw_user_meta_data->>'name',''), split_part(email,'@',1))
from auth.users on conflict (id) do nothing;

-- 4) Row Level Security: only signed-in users can touch data ---------------
alter table categories enable row level security;
alter table banks      enable row level security;
alter table members    enable row level security;
alter table expenses   enable row level security;

drop policy if exists "auth all" on categories;
create policy "auth all" on categories for all to authenticated using (true) with check (true);
drop policy if exists "auth all" on banks;
create policy "auth all" on banks for all to authenticated using (true) with check (true);
drop policy if exists "auth all" on expenses;
create policy "auth all" on expenses for all to authenticated using (true) with check (true);
drop policy if exists "auth read" on members;
create policy "auth read" on members for select to authenticated using (true);

-- 5) Starter data (edit freely) ---------------------------------------------
insert into categories (name) values ('Groceries'),('Rent'),('Utilities'),('Dining out'),('Transport'),('Shopping'),('Health'),('Entertainment') on conflict do nothing;
insert into banks (name) values ('HDFC'),('ICICI'),('SBI'),('Cash') on conflict do nothing;
