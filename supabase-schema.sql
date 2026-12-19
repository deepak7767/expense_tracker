-- Run in Supabase: SQL Editor > New query > paste all > Run
-- Safe to run more than once.

-- 1) Lookup tables ---------------------------------------------------------
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  owner_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);
create table if not exists public.category_color_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  emoji text,
  primary key (user_id, category_id)
);
alter table public.category_color_preferences add column if not exists emoji text;
create table if not exists task_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  check (name = btrim(name) and char_length(name) between 1 and 80)
);
create table if not exists banks (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  owner_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);
create table if not exists public.hidden_categories (
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  primary key (user_id, category_id)
);
create table if not exists public.hidden_banks (
  user_id uuid not null references auth.users(id) on delete cascade,
  bank_id uuid not null references public.banks(id) on delete cascade,
  primary key (user_id, bank_id)
);
alter table public.categories add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.banks add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.categories drop constraint if exists categories_name_key;
alter table public.banks drop constraint if exists banks_name_key;
create unique index if not exists categories_global_name_idx
  on public.categories (name) where owner_id is null;
create unique index if not exists categories_owner_name_idx
  on public.categories (owner_id, name) where owner_id is not null;
create unique index if not exists banks_global_name_idx
  on public.banks (name) where owner_id is null;
create unique index if not exists banks_owner_name_idx
  on public.banks (owner_id, name) where owner_id is not null;

-- members = one row per signed-up user (filled automatically, see trigger below)
create table if not exists members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz default now()
);

-- A connection is created only after the invitee accepts an invitation.
create table if not exists member_connections (
  member_one uuid not null references members(id) on delete cascade,
  member_two uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_one, member_two),
  check (member_one < member_two)
);
alter table member_connections add column if not exists share_expenses boolean not null default true;
alter table member_connections add column if not exists share_tasks boolean not null default true;

create table if not exists member_invites (
  token uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references members(id) on delete cascade,
  accepted_by uuid references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  revoked_at timestamptz,
  check (accepted_by is null or inviter_id <> accepted_by)
);
alter table member_invites add column if not exists expires_at timestamptz;
alter table member_invites add column if not exists revoked_at timestamptz;
alter table member_invites add column if not exists max_uses integer default 1;
alter table member_invites add column if not exists accepted_count integer not null default 0;
alter table member_invites add column if not exists share_expenses boolean not null default true;
alter table member_invites add column if not exists share_tasks boolean not null default true;
update member_invites
set expires_at = created_at + interval '7 days'
where expires_at is null;
alter table member_invites
  alter column expires_at set default (now() + interval '7 days'),
  alter column expires_at set not null;
alter table member_invites
  alter column max_uses set default 1;

create table if not exists member_invite_acceptances (
  invite_token uuid not null references member_invites(token) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  accepted_at timestamptz not null default now(),
  primary key (invite_token, member_id)
);
insert into member_invite_acceptances (invite_token, member_id, accepted_at)
select token, accepted_by, coalesce(accepted_at, created_at)
from member_invites
where accepted_by is not null
on conflict do nothing;
update member_invites i
set accepted_count = greatest(i.accepted_count, (
  select count(*)::integer
  from member_invite_acceptances a
  where a.invite_token = i.token
));
alter table member_invites
  drop constraint if exists member_invites_max_uses_check,
  drop constraint if exists member_invites_accepted_count_check,
  drop constraint if exists member_invites_share_check;
alter table member_invites
  add constraint member_invites_max_uses_check
    check (max_uses is null or max_uses in (1, 3, 5, 10)),
  add constraint member_invites_accepted_count_check
    check (accepted_count >= 0 and (max_uses is null or accepted_count <= max_uses)),
  add constraint member_invites_share_check
    check (share_expenses or share_tasks);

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
create index if not exists expenses_created_by_created_at_idx on expenses (created_by, created_at desc);

-- 2a) Monthly spending goals ------------------------------------------------
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  goal_type text not null check (goal_type in ('monthly', 'category')),
  category_id uuid references categories(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  visibility text not null default 'personal' check (visibility in ('personal', 'shared')),
  created_by uuid not null default auth.uid() references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (
    (goal_type = 'monthly' and category_id is null)
    or (goal_type = 'category' and category_id is not null)
  )
);
alter table public.goals drop constraint if exists goals_category_id_fkey;
alter table public.goals
  add constraint goals_category_id_fkey
  foreign key (category_id) references public.categories(id) on delete restrict;
create index if not exists goals_created_by_idx on goals (created_by);
alter table goals enable row level security;
grant select, insert, update, delete on public.goals to authenticated;

-- 2b) Personal and shared reminders ---------------------------------------
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 160),
  description text,
  category_id uuid not null references task_categories(id),
  due_on date,
  sort_order integer not null default 0,
  visibility text not null default 'personal' check (visibility in ('personal', 'shared')),
  is_done boolean not null default false,
  created_by uuid not null default auth.uid() references members(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table tasks add column if not exists due_time time;
alter table tasks add column if not exists assignee_id uuid references members(id) on delete set null;
alter table tasks add column if not exists completed_at timestamptz;
alter table tasks add column if not exists sort_order integer not null default 0;
create index if not exists tasks_due_on_idx on tasks (due_on asc);
create index if not exists tasks_created_by_idx on tasks (created_by);
create index if not exists tasks_assignee_id_idx on tasks (assignee_id);
alter table tasks enable row level security;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update on public.task_categories to authenticated;
grant select, insert, update, delete on public.categories, public.banks to authenticated;

drop table if exists public.task_hides;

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

-- Keep older rows visible to their payer when no creator was recorded.
update public.expenses set created_by = paid_by where created_by is null;

-- Used by RLS to restrict access to the current user and directly connected members.
create or replace function public.can_access_member(target_member uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(target_member = auth.uid(), false) or exists (
    select 1 from public.member_connections
    where (member_one = auth.uid() and member_two = target_member)
       or (member_two = auth.uid() and member_one = target_member)
  )
$$;
revoke all on function public.can_access_member(uuid) from public, anon;
grant execute on function public.can_access_member(uuid) to authenticated;

create or replace function public.can_access_expenses(target_member uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(target_member = auth.uid(), false) or exists (
    select 1 from public.member_connections
    where share_expenses
      and ((member_one = auth.uid() and member_two = target_member)
        or (member_two = auth.uid() and member_one = target_member))
  )
$$;
revoke all on function public.can_access_expenses(uuid) from public, anon;
grant execute on function public.can_access_expenses(uuid) to authenticated;

create or replace function public.can_access_tasks(target_member uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(target_member = auth.uid(), false) or exists (
    select 1 from public.member_connections
    where share_tasks
      and ((member_one = auth.uid() and member_two = target_member)
        or (member_two = auth.uid() and member_one = target_member))
  )
$$;
revoke all on function public.can_access_tasks(uuid) from public, anon;
grant execute on function public.can_access_tasks(uuid) to authenticated;

drop policy if exists "goals read own and shared" on goals;
create policy "goals read own and shared" on goals for select to authenticated
  using (
    created_by = auth.uid()
    or (visibility = 'shared' and public.can_access_expenses(created_by))
  );
drop policy if exists "goals create own" on goals;
create policy "goals create own" on goals for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      goal_type = 'monthly'
      or exists (
        select 1 from public.categories c
        where c.id = goals.category_id
          and (c.owner_id is null or c.owner_id = auth.uid())
      )
    )
  );
drop policy if exists "goals update own" on goals;
create policy "goals update own" on goals for update to authenticated
  using (
    created_by = auth.uid()
    or (visibility = 'shared' and public.can_access_expenses(created_by))
  )
  with check (
    (
      created_by = auth.uid()
      or (visibility = 'shared' and public.can_access_expenses(created_by))
    )
    and (
      goal_type = 'monthly'
      or exists (
        select 1 from public.categories c
        where c.id = goals.category_id
          and (c.owner_id is null or c.owner_id = goals.created_by)
      )
    )
  );
drop policy if exists "goals delete own" on goals;
create policy "goals delete own" on goals for delete to authenticated
  using (created_by = auth.uid());

drop policy if exists "task categories read" on task_categories;
create policy "task categories read" on task_categories for select to authenticated using (true);
drop policy if exists "task categories insert" on task_categories;
create policy "task categories insert" on task_categories for insert to authenticated
  with check (name = btrim(name) and char_length(name) between 1 and 80);
drop policy if exists "task categories update" on task_categories;
create policy "task categories update" on task_categories for update to authenticated
  using (true) with check (name = btrim(name) and char_length(name) between 1 and 80);

drop policy if exists "tasks read own and shared" on tasks;
create policy "tasks read own and shared" on tasks for select to authenticated
  using (
    created_by = auth.uid()
    or assignee_id = auth.uid()
    or (visibility = 'shared' and public.can_access_tasks(created_by))
  );
drop policy if exists "tasks create own" on tasks;
create policy "tasks create own" on tasks for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      assignee_id is null
      or assignee_id = auth.uid()
      or (visibility = 'shared' and public.can_access_tasks(assignee_id))
    )
  );
drop policy if exists "tasks update own and shared" on tasks;
create policy "tasks update own and shared" on tasks for update to authenticated
  using (
    created_by = auth.uid()
    or assignee_id = auth.uid()
    or (visibility = 'shared' and public.can_access_tasks(created_by))
  )
  with check (
    created_by = auth.uid()
    or assignee_id = auth.uid()
    or (visibility = 'shared' and public.can_access_tasks(created_by))
  );
drop policy if exists "tasks delete own" on tasks;
create policy "tasks delete own" on tasks for delete to authenticated
  using (
    not is_done and created_by = auth.uid()
  );

update public.tasks
set completed_at = created_at
where is_done and completed_at is null;

create or replace function public.prepare_task_assignment() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.assignee_id is not null
     and new.assignee_id <> auth.uid()
     and (new.visibility <> 'shared' or not public.can_access_member(new.assignee_id)) then
    raise exception 'Tasks can only be assigned to you or a connected member';
  end if;
  if TG_OP = 'INSERT' then
    if new.is_done then
      new.completed_at := now();
    else
      new.completed_at := null;
    end if;
  else
    if new.is_done and not old.is_done then
      new.completed_at := now();
    elsif not new.is_done then
      new.completed_at := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists prepare_task_assignment on tasks;
create trigger prepare_task_assignment before insert or update of assignee_id, visibility, is_done on tasks
  for each row execute function public.prepare_task_assignment();

create or replace function public.delete_expired_completed_tasks() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.tasks
  where is_done
    and completed_at <= now() - interval '30 days';
end $$;
revoke all on function public.delete_expired_completed_tasks() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid)
from cron.job
where jobname = 'delete-expired-completed-tasks';
select cron.schedule(
  'delete-expired-completed-tasks',
  '0 3 * * *',
  'select public.delete_expired_completed_tasks()'
);

create or replace function public.prevent_task_owner_change() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'Reminder owner cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists prevent_task_owner_change on tasks;
create trigger prevent_task_owner_change before update of created_by on tasks
  for each row execute function public.prevent_task_owner_change();

create or replace function public.prevent_goal_owner_change() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'Goal owner cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists prevent_goal_owner_change on goals;
create trigger prevent_goal_owner_change before update of created_by on goals
  for each row execute function public.prevent_goal_owner_change();

create or replace function public.accept_member_invite(invite_token uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_invite public.member_invites%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in before accepting an invite';
  end if;

  select * into v_invite
  from public.member_invites
  where token = invite_token
  for update;

  if not found then
    raise exception 'Invite link is invalid';
  end if;
  if v_invite.inviter_id = v_user then
    raise exception 'You cannot accept your own invite';
  end if;
  if exists (
    select 1
    from public.member_invite_acceptances
    where invite_token = v_invite.token and member_id = v_user
  ) then
    return v_invite.inviter_id;
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'This invite has been revoked';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'This invite has expired';
  end if;
  if v_invite.max_uses is not null and v_invite.accepted_count >= v_invite.max_uses then
    raise exception 'This invite has reached its limit';
  end if;

  insert into public.member_connections (
    member_one,
    member_two,
    share_expenses,
    share_tasks
  )
  values (
    least(v_invite.inviter_id, v_user),
    greatest(v_invite.inviter_id, v_user),
    v_invite.share_expenses,
    v_invite.share_tasks
  )
  on conflict (member_one, member_two) do update
  set share_expenses = member_connections.share_expenses or excluded.share_expenses,
      share_tasks = member_connections.share_tasks or excluded.share_tasks;

  insert into public.member_invite_acceptances (invite_token, member_id)
  values (invite_token, v_user);

  update public.member_invites
  set accepted_by = coalesce(accepted_by, v_user),
      accepted_at = coalesce(accepted_at, now()),
      accepted_count = accepted_count + 1
  where token = invite_token;

  return v_invite.inviter_id;
end $$;
revoke all on function public.accept_member_invite(uuid) from public, anon;
grant execute on function public.accept_member_invite(uuid) to authenticated;

create or replace function public.prepare_member_invite() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  recent_invites integer;
begin
  if auth.uid() is null or new.inviter_id is distinct from auth.uid() then
    raise exception 'You can only create your own invite';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.inviter_id::text, 0));
  select count(*) into recent_invites
  from public.member_invites
  where inviter_id = new.inviter_id
    and created_at > now() - interval '24 hours';
  if recent_invites >= 5 then
    raise exception 'Invite limit reached. Try again tomorrow.';
  end if;

  new.created_at := now();
  new.expires_at := new.created_at + interval '7 days';
  new.accepted_by := null;
  new.accepted_at := null;
  new.accepted_count := 0;
  new.revoked_at := null;
  return new;
end $$;
revoke all on function public.prepare_member_invite() from public, anon;
drop trigger if exists prepare_member_invite on member_invites;
create trigger prepare_member_invite before insert on member_invites
  for each row execute function public.prepare_member_invite();

create or replace function public.revoke_member_invite(invite_token uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_invite public.member_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in before revoking an invite';
  end if;

  select * into v_invite
  from public.member_invites
  where token = invite_token
  for update;

  if not found or v_invite.inviter_id <> auth.uid() then
    raise exception 'Invite not found';
  end if;

  update public.member_invites
  set revoked_at = coalesce(revoked_at, now())
  where token = invite_token;
end $$;
revoke all on function public.revoke_member_invite(uuid) from public, anon;
grant execute on function public.revoke_member_invite(uuid) to authenticated;

create or replace function public.remove_member_connection(target_member uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in before removing a member';
  end if;
  if target_member is null or target_member = auth.uid() then
    raise exception 'Select another member';
  end if;

  delete from public.member_connections
  where member_one = least(auth.uid(), target_member)
    and member_two = greatest(auth.uid(), target_member);
  if not found then
    raise exception 'Member connection not found';
  end if;
end $$;
revoke all on function public.remove_member_connection(uuid) from public, anon;
grant execute on function public.remove_member_connection(uuid) to authenticated;

-- 4) Row Level Security: signed-in users see only themselves and direct invite connections.
alter table categories enable row level security;
alter table public.category_color_preferences enable row level security;
alter table public.hidden_categories enable row level security;
alter table public.hidden_banks enable row level security;
alter table task_categories enable row level security;
alter table banks      enable row level security;
alter table members    enable row level security;
alter table expenses   enable row level security;
alter table goals      enable row level security;
alter table member_connections enable row level security;
alter table member_invites enable row level security;
alter table member_invite_acceptances enable row level security;

grant select, insert, update, delete on public.category_color_preferences to authenticated;
grant select, insert, update, delete on public.hidden_categories, public.hidden_banks to authenticated;
drop policy if exists "hidden categories read own" on public.hidden_categories;
create policy "hidden categories read own" on public.hidden_categories
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "hidden categories insert own" on public.hidden_categories;
create policy "hidden categories insert own" on public.hidden_categories
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.categories c where c.id = category_id and c.owner_id is null)
  );
drop policy if exists "hidden categories update own" on public.hidden_categories;
create policy "hidden categories update own" on public.hidden_categories
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.categories c where c.id = category_id and c.owner_id is null)
  );
drop policy if exists "hidden categories delete own" on public.hidden_categories;
create policy "hidden categories delete own" on public.hidden_categories
  for delete to authenticated using (user_id = auth.uid());
drop policy if exists "hidden banks read own" on public.hidden_banks;
create policy "hidden banks read own" on public.hidden_banks
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "hidden banks insert own" on public.hidden_banks;
create policy "hidden banks insert own" on public.hidden_banks
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.banks b where b.id = bank_id and b.owner_id is null)
  );
drop policy if exists "hidden banks update own" on public.hidden_banks;
create policy "hidden banks update own" on public.hidden_banks
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.banks b where b.id = bank_id and b.owner_id is null)
  );
drop policy if exists "hidden banks delete own" on public.hidden_banks;
create policy "hidden banks delete own" on public.hidden_banks
  for delete to authenticated using (user_id = auth.uid());
drop policy if exists "category color preferences read own" on public.category_color_preferences;
create policy "category color preferences read own" on public.category_color_preferences
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "category color preferences insert own" on public.category_color_preferences;
create policy "category color preferences insert own" on public.category_color_preferences
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.categories c where c.id = category_id)
  );
drop policy if exists "category color preferences update own" on public.category_color_preferences;
create policy "category color preferences update own" on public.category_color_preferences
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.categories c where c.id = category_id)
  );
drop policy if exists "category color preferences delete own" on public.category_color_preferences;
create policy "category color preferences delete own" on public.category_color_preferences
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "auth all" on categories;
drop policy if exists "categories read" on categories;
create policy "categories read" on categories for select to authenticated
  using (
    owner_id is null
    or public.can_access_expenses(owner_id)
    or public.can_access_tasks(owner_id)
  );
drop policy if exists "categories insert" on categories;
create policy "categories insert" on categories for insert to authenticated
  with check (
    owner_id = auth.uid()
    and name = btrim(name)
    and char_length(name) between 1 and 80
  );
drop policy if exists "categories update" on categories;
create policy "categories update" on categories for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and name = btrim(name)
    and char_length(name) between 1 and 80
  );
drop policy if exists "categories delete" on categories;
create policy "categories delete" on categories for delete to authenticated
  using (owner_id = auth.uid());
drop policy if exists "auth all" on banks;
drop policy if exists "banks read" on banks;
create policy "banks read" on banks for select to authenticated
  using (
    owner_id is null
    or public.can_access_expenses(owner_id)
    or public.can_access_tasks(owner_id)
  );
drop policy if exists "banks insert" on banks;
create policy "banks insert" on banks for insert to authenticated
  with check (
    owner_id = auth.uid()
    and name = btrim(name)
    and char_length(name) between 1 and 80
  );
drop policy if exists "banks update" on banks;
create policy "banks update" on banks for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and name = btrim(name)
    and char_length(name) between 1 and 80
  );
drop policy if exists "banks delete" on banks;
create policy "banks delete" on banks for delete to authenticated
  using (owner_id = auth.uid());
drop policy if exists "auth all" on expenses;
drop policy if exists "expenses read connected" on expenses;
create policy "expenses read connected" on expenses for select to authenticated
  using (
    created_by = auth.uid()
    or paid_by = auth.uid()
    or (public.can_access_expenses(created_by) and public.can_access_expenses(paid_by))
  );
drop policy if exists "expenses insert connected" on expenses;
create policy "expenses insert connected" on expenses for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.can_access_expenses(paid_by)
    and exists (
      select 1 from public.categories c
      where c.id = expenses.category_id and (c.owner_id is null or c.owner_id = auth.uid())
    )
    and exists (
      select 1 from public.banks b
      where b.id = expenses.bank_id and (b.owner_id is null or b.owner_id = auth.uid())
    )
  );
drop policy if exists "expenses update own" on expenses;
create policy "expenses update own" on expenses for update to authenticated
  using (created_by = auth.uid() and public.can_access_expenses(paid_by))
  with check (
    created_by = auth.uid()
    and public.can_access_expenses(paid_by)
    and exists (
      select 1 from public.categories c
      where c.id = expenses.category_id and (c.owner_id is null or c.owner_id = auth.uid())
    )
    and exists (
      select 1 from public.banks b
      where b.id = expenses.bank_id and (b.owner_id is null or b.owner_id = auth.uid())
    )
  );
drop policy if exists "expenses delete own" on expenses;
create policy "expenses delete own" on expenses for delete to authenticated
  using (created_by = auth.uid() and public.can_access_expenses(paid_by));
drop policy if exists "auth read" on members;
drop policy if exists "members read connected" on members;
create policy "members read connected" on members for select to authenticated
  using (public.can_access_member(id));
grant update (name) on public.members to authenticated;
drop policy if exists "members update own name" on members;
create policy "members update own name" on members for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and name = btrim(name)
    and char_length(name) between 1 and 80
  );
drop policy if exists "connections read own" on member_connections;
create policy "connections read own" on member_connections for select to authenticated
  using (member_one = auth.uid() or member_two = auth.uid());
drop policy if exists "invites read own" on member_invites;
create policy "invites read own" on member_invites for select to authenticated
  using (inviter_id = auth.uid() or accepted_by = auth.uid());
drop policy if exists "invites create own" on member_invites;
create policy "invites create own" on member_invites for insert to authenticated
  with check (
    inviter_id = auth.uid() and accepted_by is null and accepted_at is null and revoked_at is null
  );

create or replace function public.get_expense_logging_streak(p_today date, p_timezone text)
returns integer
language sql stable set search_path = public, pg_temp as $$
  with logged_days as (
    select distinct (created_at at time zone p_timezone)::date as logged_on
    from public.expenses
    where created_by = auth.uid()
      and created_at is not null
      and (created_at at time zone p_timezone)::date <= p_today
  ), streak_start as (
    select case
      when exists (select 1 from logged_days where logged_on = p_today) then p_today
      else p_today - 1
    end as logged_on
  ), streak_days as (
    select logged_days.logged_on
    from logged_days, streak_start
    where logged_days.logged_on <= streak_start.logged_on
  ), streak_groups as (
    select logged_on + row_number() over (order by logged_on desc)::integer as group_id
    from streak_days
  )
  select count(*)::integer
  from streak_groups
  where group_id = (
    select logged_on + 1
    from streak_days
    order by logged_on desc
    limit 1
  )
$$;
revoke all on function public.get_expense_logging_streak(date, text) from public, anon;
grant execute on function public.get_expense_logging_streak(date, text) to authenticated;

create or replace function public.get_dashboard_expense_summary(p_start date, p_end date)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(summary) order by summary.spent_on, summary.category_id, summary.paid_by), '[]'::jsonb)
  from (
    select e.spent_on, e.category_id, e.paid_by,
           sum(e.amount)::numeric as total, count(*)::bigint as expense_count
    from public.expenses e
    where e.spent_on between p_start and p_end
    group by e.spent_on, e.category_id, e.paid_by
  ) as summary
$$;
revoke all on function public.get_dashboard_expense_summary(date, date) from public, anon;
grant execute on function public.get_dashboard_expense_summary(date, date) to authenticated;

create or replace function public.get_lookup_usage(p_start date, p_end date)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(lookup_usage_rows) order by lookup_usage_rows.lookup_type, lookup_usage_rows.lookup_id), '[]'::jsonb)
  from (
    select 'category'::text as lookup_type, e.category_id as lookup_id, count(*)::bigint as expense_count
    from public.expenses e
    where e.spent_on between p_start and p_end
    group by e.category_id
    union all
    select 'bank'::text, e.bank_id, count(*)::bigint
    from public.expenses e
    where e.spent_on between p_start and p_end
    group by e.bank_id
  ) as lookup_usage_rows
$$;
revoke all on function public.get_lookup_usage(date, date) from public, anon;
grant execute on function public.get_lookup_usage(date, date) to authenticated;

create or replace function public.reorder_tasks(task_ids uuid[])
returns setof public.tasks
language plpgsql set search_path = public, pg_temp as $$
declare
  first_due_on date;
  visible_count integer;
  open_count integer;
  updated_count integer;
begin
  if task_ids is null or cardinality(task_ids) = 0
     or array_position(task_ids, null) is not null
     or cardinality(task_ids) <> (select count(distinct item_id) from unnest(task_ids) as items(item_id)) then
    raise exception 'Invalid task order';
  end if;

  perform 1
  from public.tasks
  where id = any(task_ids)
  order by id
  for update;

  select due_on into first_due_on
  from public.tasks
  where id = task_ids[1];
  if not found then
    raise exception 'Tasks are no longer available';
  end if;

  select count(*)::integer,
         count(*) filter (where not is_done and due_on is not distinct from first_due_on)::integer
  into visible_count, open_count
  from public.tasks
  where id = any(task_ids);
  if visible_count <> cardinality(task_ids) or open_count <> cardinality(task_ids) then
    raise exception 'Tasks changed and could not be reordered';
  end if;

  return query
  update public.tasks as t
  set sort_order = ordered.position - 1
  from unnest(task_ids) with ordinality as ordered(id, position)
  where t.id = ordered.id
  returning t.*;
  get diagnostics updated_count = row_count;

  if updated_count <> cardinality(task_ids) then
    raise exception 'Tasks changed and could not be reordered';
  end if;
end $$;
revoke all on function public.reorder_tasks(uuid[]) from public, anon;
grant execute on function public.reorder_tasks(uuid[]) to authenticated;

-- 5) Starter data (edit freely) ---------------------------------------------
insert into categories (name) values ('Groceries'),('Rent'),('Salaries'),('Food'),('Transport'),('Shopping') on conflict do nothing;
insert into task_categories (name) values ('Household'),('Job'),('Others') on conflict do nothing;
insert into banks (name) values ('HDFC Debit'),('SBI Debit'),('AXIS Debit'),('Cash'),('Kiwi Credit'),('Flipkart Axis'),('Scapia') on conflict do nothing;
