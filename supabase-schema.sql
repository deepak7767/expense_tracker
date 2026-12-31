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

-- Task categories belong to their creator; the starter ones have no owner and cannot be renamed.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'task_categories' and column_name = 'owner_id'
  ) then
    alter table public.task_categories
      add column owner_id uuid references auth.users(id) on delete set null;
    -- Once only: give an existing custom category to whoever first used it.
    update public.task_categories c
    set owner_id = (
      select t.created_by from public.tasks t
      where t.category_id = c.id
      order by t.created_at limit 1
    )
    where c.name not in ('Household', 'Job', 'Others');
  end if;
end $$;
alter table public.task_categories alter column owner_id set default auth.uid();

drop policy if exists "task categories read" on task_categories;
create policy "task categories read" on task_categories for select to authenticated using (true);
drop policy if exists "task categories insert" on task_categories;
create policy "task categories insert" on task_categories for insert to authenticated
  with check (owner_id = auth.uid() and name = btrim(name) and char_length(name) between 1 and 80);
drop policy if exists "task categories update" on task_categories;
create policy "task categories update" on task_categories for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and name = btrim(name) and char_length(name) between 1 and 80);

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
    where member_invite_acceptances.invite_token = v_invite.token and member_id = v_user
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
  if to_regclass('public.habit_group_members') is not null then
    delete from public.habit_group_members gm
    using public.habit_groups g
    where gm.group_id = g.id
      and ((g.created_by = auth.uid() and gm.member_id = target_member)
        or (g.created_by = target_member and gm.member_id = auth.uid()));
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
    select e.spent_on, e.category_id, e.paid_by, e.bank_id,
           sum(e.amount)::numeric as total, count(*)::bigint as expense_count
    from public.expenses e
    where e.spent_on between p_start and p_end
    group by e.spent_on, e.category_id, e.paid_by, e.bank_id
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

-- When a task was last changed, for the day-end reminder.
alter table public.tasks add column if not exists updated_at timestamptz;
create or replace function public.touch_task() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists touch_task on public.tasks;
create trigger touch_task before insert or update on public.tasks
  for each row execute function public.touch_task();

-- 6) Habits module -----------------------------------------------------------
-- Habits module ---------------------------------------------------------------
-- Run once in the Supabase SQL editor AFTER supabase-schema.sql. Safe to re-run.
--
-- Habits uses the app's general member_connections. People are invited and removed
-- through the general People dialog; no separate habit invite or friend network exists.
--
-- Concepts
--   habit         one thing to track inside a group.
--   group         up to 20 members, including groups of two. Every member of a
--                 group tracks every habit in it, which is what makes it head to head.
--   kind          'check'  = yes/no each day (target is 1)
--                 'number' = measurable daily target, e.g. 8000 steps, 2 litres
--   done day      a day whose logged value is >= the habit's target
--   streak        consecutive logged days, achieved or not. A streak stays alive until the end of the
--                 following day, so it is not lost before you have had your chance today.
--   points        10 per done day, plus 5 bonus for each day that is the 7th or later
--                 day of an unbroken run. Badges are derived from streaks and totals.

-- 1) Tables -------------------------------------------------------------------
drop table if exists public.habit_invite_acceptances;
drop table if exists public.habit_invites;
do $$
begin
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'habit_friendships' and c.relkind = 'v'
  ) then
    drop view public.habit_friendships;
  elsif exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'habit_friendships' and c.relkind in ('r', 'p')
  ) then
    drop table public.habit_friendships cascade;
  end if;
end $$;
drop function if exists public.accept_habit_invite(uuid);
drop function if exists public.revoke_habit_invite(uuid);
drop function if exists public.remove_habit_friend(uuid);
drop function if exists public.prepare_habit_invite();
drop function if exists public.add_habit_group_member(uuid, uuid);

-- Compatibility view for older clients still expecting the old Habits friend table.
-- It resolves people from general member_connections, so no isolated Habits network remains.
grant select (member_one, member_two, created_at) on public.member_connections to authenticated;
create or replace view public.habit_friendships
with (security_invoker = true) as
  select
    least(member_one, member_two) as member_one,
    greatest(member_one, member_two) as member_two,
    created_at
  from public.member_connections
  where member_one = auth.uid() or member_two = auth.uid();
grant select on public.habit_friendships to authenticated;

create table if not exists public.habit_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  kind text not null default 'friends' check (kind = 'friends'),
  created_by uuid not null default auth.uid() references public.members(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.habit_groups drop constraint if exists habit_groups_kind_check;
drop trigger if exists prevent_habit_group_kind_change on public.habit_groups;
update public.habit_groups set kind = 'friends' where kind = 'couple';
alter table public.habit_groups add constraint habit_groups_kind_check check (kind = 'friends');

create table if not exists public.habit_group_members (
  group_id uuid not null references public.habit_groups(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index if not exists habit_group_members_member_idx on public.habit_group_members (member_id);

create table if not exists public.habit_group_invites (
  token uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.habit_groups(id) on delete cascade,
  created_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  revoked_at timestamptz,
  accepted_count integer not null default 0 check (accepted_count >= 0)
);
create index if not exists habit_group_invites_group_idx
  on public.habit_group_invites (group_id, created_at desc);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.members(id) on delete cascade,
  group_id uuid not null references public.habit_groups(id) on delete cascade,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 80),
  emoji text check (emoji is null or char_length(emoji) <= 8),
  kind text not null default 'check' check (kind in ('check', 'number')),
  target numeric(12,2) not null default 1 check (target > 0),
  unit text check (unit is null or char_length(unit) <= 20),
  created_at timestamptz not null default now(),
  check (kind = 'number' or target = 1)
);
-- A habit with no group is personal: only its owner sees and tracks it.
alter table public.habits alter column group_id drop not null;
-- at_least: meeting means value >= target. at_most: a limit, value <= target.
alter table public.habits add column if not exists goal text not null default 'at_least' check (goal in ('at_least', 'at_most'));
create index if not exists habits_owner_idx on public.habits (owner_id);
create index if not exists habits_group_idx on public.habits (group_id);

create table if not exists public.habit_logs (
  habit_id uuid not null references public.habits(id) on delete cascade,
  member_id uuid not null default auth.uid() references public.members(id) on delete cascade,
  log_date date not null,
  value numeric(12,2) not null check (value >= 0 and value <= 1000000),
  updated_at timestamptz not null default now(),
  primary key (habit_id, member_id, log_date)
);
create index if not exists habit_logs_member_date_idx on public.habit_logs (member_id, log_date desc);

alter table public.habit_groups enable row level security;
alter table public.habit_group_members enable row level security;
alter table public.habit_group_invites enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;

-- 2) Access helpers (security definer so policies never recurse) ----------------
create or replace function public.is_habit_friend(target uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.can_access_member(target)
$$;

create or replace function public.is_habit_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.habit_group_members where group_id = p_group and member_id = auth.uid()
  )
$$;

create or replace function public.is_habit_group_creator(p_group uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.habit_groups where id = p_group and created_by = auth.uid()
  )
$$;

-- Is p_member one of the people who track this habit?
create or replace function public.is_habit_participant(p_habit uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.habits h
    where h.id = p_habit
      and (
        (h.group_id is null and h.owner_id = p_member)
        or exists (
          select 1 from public.habit_group_members gm
          where gm.group_id = h.group_id and gm.member_id = p_member
        )
      )
  )
$$;

-- Whose name the habit screens may show: yourself and people in your groups.
create or replace function public.can_see_habit_member(target uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(target = auth.uid(), false)
    or exists (
      select 1
      from public.habit_group_members mine
      join public.habit_group_members theirs on theirs.group_id = mine.group_id
      where mine.member_id = auth.uid() and theirs.member_id = target
    )
$$;

drop function if exists public.is_habit_friend(uuid);
revoke all on function public.is_habit_group_member(uuid) from public, anon;
revoke all on function public.is_habit_group_creator(uuid) from public, anon;
revoke all on function public.is_habit_participant(uuid, uuid) from public, anon;
revoke all on function public.can_see_habit_member(uuid) from public, anon;
grant execute on function public.is_habit_group_member(uuid) to authenticated;
grant execute on function public.is_habit_group_creator(uuid) to authenticated;
grant execute on function public.is_habit_participant(uuid, uuid) to authenticated;
grant execute on function public.can_see_habit_member(uuid) to authenticated;

-- 3) Row Level Security -----------------------------------------------------------
-- Group visibility and creation. Members are added only by accepting a group link.
grant select, insert, update, delete on public.habit_groups to authenticated;
drop policy if exists "habit groups read" on public.habit_groups;
create policy "habit groups read" on public.habit_groups for select to authenticated
  using (created_by = auth.uid() or public.is_habit_group_member(id));
drop policy if exists "habit groups insert" on public.habit_groups;
create policy "habit groups insert" on public.habit_groups for insert to authenticated
  with check (created_by = auth.uid());
drop policy if exists "habit groups update" on public.habit_groups;
create policy "habit groups update" on public.habit_groups for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists "habit groups delete" on public.habit_groups;
create policy "habit groups delete" on public.habit_groups for delete to authenticated
  using (created_by = auth.uid());

grant select on public.habit_group_members to authenticated;
drop policy if exists "habit group members read" on public.habit_group_members;
create policy "habit group members read" on public.habit_group_members for select to authenticated
  using (public.is_habit_group_member(group_id));

grant select, insert on public.habit_group_invites to authenticated;
drop policy if exists "habit group invites read owner" on public.habit_group_invites;
create policy "habit group invites read owner" on public.habit_group_invites for select to authenticated
  using (exists (
    select 1 from public.habit_groups g
    where g.id = group_id and g.created_by = auth.uid()
  ));
drop policy if exists "habit group invites create owner" on public.habit_group_invites;
create policy "habit group invites create owner" on public.habit_group_invites for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.habit_groups g
      where g.id = group_id and g.created_by = auth.uid()
    )
  );

grant select, insert, update, delete on public.habits to authenticated;
drop policy if exists "habits read" on public.habits;
create policy "habits read" on public.habits for select to authenticated
  using (owner_id = auth.uid() or (group_id is not null and public.is_habit_group_member(group_id)));
drop policy if exists "habits insert" on public.habits;
create policy "habits insert" on public.habits for insert to authenticated
  with check (
    owner_id = auth.uid()
      and (group_id is null or public.is_habit_group_member(group_id))
  );
drop policy if exists "habits update own" on public.habits;
create policy "habits update own" on public.habits for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (group_id is null or public.is_habit_group_member(group_id)));
drop policy if exists "habits delete own" on public.habits;
create policy "habits delete own" on public.habits for delete to authenticated
  using (owner_id = auth.uid());

-- Logs: you write only your own; you read yours and your co-participants'. The date
-- window allows for time zones and a little back-filling, but not rewriting history.
grant select, insert, update, delete on public.habit_logs to authenticated;
drop policy if exists "habit logs read" on public.habit_logs;
create policy "habit logs read" on public.habit_logs for select to authenticated
  using (
    public.is_habit_participant(habit_id, auth.uid())
    and public.is_habit_participant(habit_id, member_id)
  );
drop policy if exists "habit logs insert own" on public.habit_logs;
create policy "habit logs insert own" on public.habit_logs for insert to authenticated
  with check (
    member_id = auth.uid()
    and public.is_habit_participant(habit_id, auth.uid())
    and log_date between current_date - 7 and current_date + 1
  );
drop policy if exists "habit logs update own" on public.habit_logs;
create policy "habit logs update own" on public.habit_logs for update to authenticated
  using (member_id = auth.uid() and log_date between current_date - 7 and current_date + 1)
  with check (
    member_id = auth.uid()
    and public.is_habit_participant(habit_id, auth.uid())
    and log_date between current_date - 7 and current_date + 1
  );
drop policy if exists "habit logs delete own" on public.habit_logs;
create policy "habit logs delete own" on public.habit_logs for delete to authenticated
  using (member_id = auth.uid() and log_date between current_date - 7 and current_date + 1);

-- Names come from this function, not a broader members policy.
create or replace function public.habit_network_names() returns table (id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.name from public.members m where public.can_see_habit_member(m.id)
$$;
revoke all on function public.habit_network_names() from public, anon;
grant execute on function public.habit_network_names() to authenticated;

-- 4) Triggers -----------------------------------------------------------------------
-- The creator of a group is its first member.
create or replace function public.add_habit_group_creator() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.habit_group_members (group_id, member_id)
  values (new.id, new.created_by)
  on conflict do nothing;
  return new;
end $$;
revoke all on function public.add_habit_group_creator() from public, anon, authenticated;
drop trigger if exists add_habit_group_creator on public.habit_groups;
create trigger add_habit_group_creator after insert on public.habit_groups
  for each row execute function public.add_habit_group_creator();

-- Group kind is fixed once created, and a group is limited in size.
create or replace function public.prevent_habit_group_kind_change() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.kind is distinct from old.kind or new.created_by is distinct from old.created_by then
    raise exception 'A group''s type and owner cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists prevent_habit_group_kind_change on public.habit_groups;
create trigger prevent_habit_group_kind_change before update on public.habit_groups
  for each row execute function public.prevent_habit_group_kind_change();

create or replace function public.limit_habit_group_size() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_count integer;
begin
  perform 1 from public.habit_groups where id = new.group_id for update;
  select count(*) into v_count from public.habit_group_members where group_id = new.group_id;
  if v_count >= 20 then
    raise exception 'A group can have up to 20 people';
  end if;
  return new;
end $$;
revoke all on function public.limit_habit_group_size() from public, anon, authenticated;
drop trigger if exists limit_habit_group_size on public.habit_group_members;
create trigger limit_habit_group_size before insert on public.habit_group_members
  for each row execute function public.limit_habit_group_size();

create or replace function public.prepare_habit_group_invite() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.habit_groups where id = new.group_id and created_by = auth.uid()
  ) then
    raise exception 'Only the group owner can create an invite link';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  new.expires_at := new.created_at + interval '24 hours';
  new.revoked_at := null;
  new.accepted_count := 0;
  return new;
end $$;
revoke all on function public.prepare_habit_group_invite() from public, anon, authenticated;
drop trigger if exists prepare_habit_group_invite on public.habit_group_invites;
create trigger prepare_habit_group_invite before insert on public.habit_group_invites
  for each row execute function public.prepare_habit_group_invite();

-- A habit cannot move between owners or groups, and a number habit's kind is fixed.
create or replace function public.prevent_habit_identity_change() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.owner_id is distinct from old.owner_id
     or new.group_id is distinct from old.group_id
     or new.kind is distinct from old.kind then
    raise exception 'A habit''s owner, group and type cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists prevent_habit_identity_change on public.habits;
create trigger prevent_habit_identity_change before update on public.habits
  for each row execute function public.prevent_habit_identity_change();

create or replace function public.touch_habit_log() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists touch_habit_log on public.habit_logs;
create trigger touch_habit_log before insert or update on public.habit_logs
  for each row execute function public.touch_habit_log();

-- Accepting a valid link joins only that group; no general People connection is created.
create or replace function public.accept_habit_group_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_invite public.habit_group_invites%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in before accepting a group invite';
  end if;
  select * into v_invite
  from public.habit_group_invites
  where token = p_token
  for update;
  if not found then
    raise exception 'Group invite link is invalid';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'This group invite has been revoked';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'This group invite has expired';
  end if;
  if exists (
    select 1 from public.habit_group_members
    where group_id = v_invite.group_id and member_id = v_user
  ) then
    return v_invite.group_id;
  end if;
  insert into public.habit_group_members (group_id, member_id)
  values (v_invite.group_id, v_user);
  update public.habit_group_invites
  set accepted_count = accepted_count + 1
  where token = p_token;
  return v_invite.group_id;
end $$;
revoke all on function public.accept_habit_group_invite(uuid) from public, anon;
grant execute on function public.accept_habit_group_invite(uuid) to authenticated;

create or replace function public.revoke_habit_group_invite(p_token uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in before revoking a group invite';
  end if;
  update public.habit_group_invites i
  set revoked_at = coalesce(i.revoked_at, now())
  where i.token = p_token
    and exists (
      select 1 from public.habit_groups g
      where g.id = i.group_id and g.created_by = auth.uid()
    );
  if not found then
    raise exception 'Group invite not found';
  end if;
end $$;
revoke all on function public.revoke_habit_group_invite(uuid) from public, anon;
grant execute on function public.revoke_habit_group_invite(uuid) to authenticated;

-- The owner can remove anyone else; anyone else can remove only themselves (leave).
create or replace function public.remove_habit_group_member(p_group uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  select created_by into v_owner from public.habit_groups where id = p_group;
  if v_owner is null then
    raise exception 'Group not found';
  end if;
  if p_member = v_owner then
    raise exception 'The owner cannot leave. Delete the group instead.';
  end if;
  if auth.uid() <> v_owner and auth.uid() <> p_member then
    raise exception 'You can only remove yourself';
  end if;
  delete from public.habit_group_members where group_id = p_group and member_id = p_member;
  if not found then
    raise exception 'Member not found';
  end if;
end $$;
revoke all on function public.remove_habit_group_member(uuid, uuid) from public, anon;
grant execute on function public.remove_habit_group_member(uuid, uuid) to authenticated;

-- 6) Stats ----------------------------------------------------------------------------
-- One row per (habit, participant) for every habit the caller can see. p_today is the
-- caller's local date, so streaks follow their calendar rather than the server's.
-- Runs as the caller, so Row Level Security decides which habits and logs are counted.
-- The result columns changed, which "create or replace" cannot do.
drop function if exists public.habit_stats_all(date);
create or replace function public.habit_stats_all(p_today date)
returns table (
  habit_id uuid,
  member_id uuid,
  current_streak integer,
  best_streak integer,
  total_done integer,
  done_7 integer,
  done_30 integer,
  total_value numeric,
  today_value numeric,
  points integer,
  logged_30 integer,
  missing_days date[]
)
language sql stable set search_path = public, pg_temp as $$
  with parts as (
    select h.id as habit_id, gm.member_id
    from public.habits h
    join public.habit_group_members gm on gm.group_id = h.group_id
    union all
    select h.id, h.owner_id from public.habits h where h.group_id is null
  ),
  logs as (
    select l.habit_id, l.member_id, l.log_date, l.value, (l.value > 0 and case when h.goal = 'at_most' then l.value <= h.target else l.value >= h.target end) as is_done
    from public.habit_logs l
    join public.habits h on h.id = l.habit_id
    join parts p on p.habit_id = l.habit_id and p.member_id = l.member_id
    where l.log_date <= p_today
  ),
  done_days as (
    select d.habit_id, d.member_id, d.log_date,
      d.log_date - (row_number() over (partition by d.habit_id, d.member_id order by d.log_date))::integer as island
    from logs d where d.is_done
  ),
  ranked as (
    select r.habit_id, r.member_id, r.log_date, r.island,
      row_number() over (partition by r.habit_id, r.member_id, r.island order by r.log_date) as run_pos
    from done_days r
  ),
  -- The logging streak counts days with any entry, achieved or missed (value 0).
  -- Strict runs of consecutive days give the best streak.
  entry_days as (
    select d.habit_id, d.member_id, d.log_date,
      d.log_date - (row_number() over (partition by d.habit_id, d.member_id order by d.log_date))::integer as island,
      lag(d.log_date) over (partition by d.habit_id, d.member_id order by d.log_date) as prev_date
    from logs d
  ),
  bests as (
    select b.habit_id, b.member_id, max(b.len)::integer as best_streak
    from (
      select habit_id, member_id, count(*) as len from entry_days group by habit_id, member_id, island
    ) b group by b.habit_id, b.member_id
  ),
  -- A gap breaks the current streak only once one of its days is too old to fill in
  -- (more than 7 days back). Until then the streak waits and the gap is not counted.
  marked as (
    select e.habit_id, e.member_id, e.log_date,
      count(*) filter (where e.log_date - e.prev_date > 1 and e.prev_date + 1 < p_today - 7)
        over (partition by e.habit_id, e.member_id order by e.log_date) as chain
    from entry_days e
  ),
  chains as (
    select distinct on (c.habit_id, c.member_id)
      c.habit_id, c.member_id, min(c.log_date) as first_day, max(c.log_date) as last_day, count(*)::integer as len
    from marked c
    group by c.habit_id, c.member_id, c.chain
    order by c.habit_id, c.member_id, c.chain desc
  ),
  streaks as (
    select b.habit_id, b.member_id,
      case when c.last_day >= p_today - 8 then c.len else 0 end as current_streak,
      b.best_streak,
      case when c.last_day >= p_today - 8 then array(
        select day::date
        from generate_series(greatest(c.first_day + 1, p_today - 7)::timestamp, (p_today - 1)::timestamp, interval '1 day') day
        where not exists (
          select 1 from logs l where l.habit_id = c.habit_id and l.member_id = c.member_id and l.log_date = day::date
        )
        order by day desc
      ) else '{}'::date[] end as missing_days
    from bests b
    join chains c on c.habit_id = b.habit_id and c.member_id = b.member_id
  ),
  agg as (
    select a.habit_id, a.member_id,
      (count(*) filter (where a.is_done))::integer as total_done,
      (count(*) filter (where a.is_done and a.log_date > p_today - 7))::integer as done_7,
      (count(*) filter (where a.is_done and a.log_date > p_today - 30))::integer as done_30,
      -- Today counts towards the success rate only once it is achieved or marked missed.
      (count(*) filter (where a.log_date > p_today - 30 and (a.log_date < p_today or a.is_done or a.value = 0)))::integer as logged_30,
      sum(a.value) as total_value,
      coalesce(sum(a.value) filter (where a.log_date = p_today), 0) as today_value
    from logs a group by a.habit_id, a.member_id
  ),
  pts as (
    select r.habit_id, r.member_id,
      (sum(10 + case when r.run_pos >= 7 then 5 else 0 end))::integer as points
    from ranked r group by r.habit_id, r.member_id
  )
  select p.habit_id, p.member_id,
    coalesce(s.current_streak, 0)::integer,
    coalesce(s.best_streak, 0)::integer,
    coalesce(a.total_done, 0),
    coalesce(a.done_7, 0),
    coalesce(a.done_30, 0),
    coalesce(a.total_value, 0),
    coalesce(a.today_value, 0),
    coalesce(t.points, 0),
    coalesce(a.logged_30, 0),
    coalesce(s.missing_days, '{}'::date[])
  from parts p
  left join streaks s on s.habit_id = p.habit_id and s.member_id = p.member_id
  left join agg a on a.habit_id = p.habit_id and a.member_id = p.member_id
  left join pts t on t.habit_id = p.habit_id and t.member_id = p.member_id
$$;
revoke all on function public.habit_stats_all(date) from public, anon;
grant execute on function public.habit_stats_all(date) to authenticated;

-- Tell Supabase/PostgREST to refresh its table and RPC schema cache after this migration.
NOTIFY pgrst, 'reload schema';
