# Habits module: design spec

A fourth section of the app, next to Expenses and Tasks. You track daily habits alone, with
a partner, or with friends, and compete on streaks, points and measurable results.

## What you can do

| | |
|---|---|
| **Friends** | Invite people with a link (same flow as expense invites). Friends are a separate list from expense/task connections: a habit friend never sees your expenses or tasks, and never appears in "Paid by". |
| **Groups** | A **Couple** group (exactly 2 people) or a **Friends** group (up to 20). Only the owner adds people, and only from their friends list. |
| **Habits** | **Personal** (just you) or **in a group**. Everyone in the group tracks every habit in it, so it is head to head. |
| **Tracking** | **Yes / no**: one check-in a day. **Measure a number**: a daily target with a unit (8000 steps, 2 litres, 30 pages). A day is *done* when the logged value reaches the target. |
| **Competing** | Per-habit and group-wide leaderboards sorted by Streak, Points or This week. Couple groups also get a head-to-head points bar. |
| **Motivation** | Points and badges, all derived from the logs. |

## Rules

- **Streak**: consecutive done days. A streak stays alive until the end of the *next* day, so
  at 9am you still have today to keep it. Miss a whole day and it resets to 0 (your best streak is kept).
- **Points**: 10 per done day, plus 5 bonus on every day that is the 7th or later of an unbroken run.
  Example: an 8-day run is 8 x 10 + 2 x 5 = 90.
- **Badges** (derived, never stored): First check-in, 7 / 30 / 100 / 365-day streak, 50 and 100 days done.
- **Back-filling**: you can log today and the previous 3 days, never further and never the future.
  This is enforced in the database, not just the UI.
- **Time zones**: the app sends your local date, so streaks follow your calendar, not the server's.
- **Ties** share a rank. Nobody is crowned by an arbitrary tiebreak.
- You only ever write your own logs. Nobody can log on someone else's behalf.

## Data model (`supabase-schema.sql`)

```
habit_friendships(member_one, member_two)           separate from member_connections
habit_invites(token, inviter_id, expires_at, revoked_at, max_uses, accepted_count)
habit_invite_acceptances(invite_token, member_id)
habit_groups(id, name, kind couple|friends, created_by)
habit_group_members(group_id, member_id)
habits(id, owner_id, group_id null=personal, title, emoji, kind check|number, target, unit)
habit_logs(habit_id, member_id, log_date, value)    one row per person per habit per day
```

Functions: `accept_habit_invite`, `revoke_habit_invite`, `remove_habit_friend`,
`add_habit_group_member`, `remove_habit_group_member`, `habit_network_names`, and
`habit_stats_all(p_today)`, which returns every streak, point total and weekly count in one
query (gaps-and-islands in SQL, so history is never downloaded to the phone).

## Security

- Row Level Security on every table. The same rules apply whatever the app code does.
- Friends and group membership change only through functions that check who is asking.
- Group size limits, invite rate limits (5 a day) and "owner/group/type never change" are database triggers.
- `habit_network_names()` supplies names for the Habits screens. There is deliberately **no**
  policy on `members`, otherwise habit friends would leak into the Expenses "Paid by" list.
- Deleting your account deletes your habits, logs and groups (cascade). **A group you own is
  deleted for everyone**, and habits you created in someone else's group disappear for them too.

## Screens

1. **Today**: progress for the day, then Personal and each group. Each card has a 7-day strip,
   your streak, your standing in the group, and a one-tap check (or a number box). Tap a card
   for its detail.
2. **Habit detail**: log any of the last 4 days, 14-day dots per person, leaderboard with sorting,
   edit / delete for the habit's owner.
3. **Leaderboard**: choose a group; combined ranking across its habits, then habit by habit.
4. **Friends**: friend list, invite links (1, 3, 5, 10 people or open for 7 days), groups.

The `+` button on the Habits tab adds a habit. Long-pressing it offers Expense / Task / Habit.

## Not in this version (easy follow-ups)

- Weekly-frequency habits ("4 times a week") and "less than" targets (screen time).
- Group-join invite links (today: friend first, then owner adds them).
- Reminders and push notifications.
- Challenges with an end date and a winner.
- Reactions or nudges between friends.

## Testing

`supabase/tests/run-habits-tests.sh` runs the schema (twice, to prove it is safe to re-run) and 52
checks on plain Postgres: invites, group limits, who can see and write what, streak and points maths,
leaving and removing. No Supabase project needed:

```
PGHOST=localhost PGUSER=postgres supabase/tests/run-habits-tests.sh
```
