# Habits module: design spec

A fourth section of the app, next to Expenses and Tasks. Habits belong to a group of up to
20 connected people, and compete on streaks, points and measurable results.

## What you can do

| | |
|---|---|
| **People** | People join a group through its invite link. This gives access to that group's habits only. |
| **Groups** | Groups hold up to 20 people and can be as small as two. The owner shares an invite link, valid for 24 hours. |
| **Habits** | A habit is personal (only you see it) or belongs to a group, where everyone tracks it head to head. |
| **Tracking** | **Yes / no**: one check-in a day. **Measure a number**: a daily target with a unit (8000 steps, 2 litres, 30 pages). A day is *done* when the logged value reaches the target. |
| **Competing** | Per-habit and group-wide leaderboards sorted by Streak, Points or This week. Two-person groups also get a head-to-head points bar. |
| **Motivation** | Points and badges, all derived from the logs. |

## Rules

- **Missed**: double tap a yes/no check, or choose "Missed it" in the banner. It is stored as 0,
  shows red, earns no points and keeps the logging streak.
- **Logging streak**: consecutive logged days, achieved or not. An unlogged past day greys the
  flame and shows a banner; the streak breaks only once that day is more than 7 days old.
- **Success rate**: share of logged days in the last 30 on which the goal was met.
- **Editing**: entries can be added or changed for today and the previous 7 days.
- **Points**: 10 per done day, plus 5 bonus on every day that is the 7th or later of an unbroken run.
  Example: an 8-day run is 8 x 10 + 2 x 5 = 90.
- **Badges** (derived, never stored): First check-in, 7 / 30 / 100 / 365-day streak, 50 and 100 days done.
- **Back-filling**: never further than 7 days and never the future. This is enforced in the database,
  not just the UI.
- **Time zones**: the app sends your local date, so streaks follow your calendar, not the server's.
- **Ties** share a rank. Nobody is crowned by an arbitrary tiebreak.
- You only ever write your own logs. Nobody can log on someone else's behalf.

## Data model (`supabase-schema.sql`)

```
habit_groups(id, name, kind='friends', created_by)
habit_group_members(group_id, member_id)
habits(id, owner_id, group_id, title, emoji, kind check|number, target, unit)
habit_logs(habit_id, member_id, log_date, value)    one row per person per habit per day
```

Functions: `accept_habit_group_invite`, `revoke_habit_group_invite`, `remove_habit_group_member`, `habit_network_names`, and
`habit_stats_all(p_today)`, which returns every streak, point total and weekly count in one
query (gaps-and-islands in SQL, so history is never downloaded to the phone).

## Security

- Row Level Security on every table. The same rules apply whatever the app code does.
- Group membership changes only through functions that check who is asking.
- Group size limits and "owner/group/type never change" are enforced by database triggers.
- `habit_network_names()` supplies names for the Habits screens. The module does not broaden
  access to the `members` table.
- Deleting your account deletes your habits, logs and groups (cascade). **A group you own is
  deleted for everyone**, and habits you created in someone else's group disappear for them too.

## Screens

1. **Today**: progress for the day, then each group. Each card has a 7-day strip,
   your streak, your standing in the group, and a one-tap check (or a number box). Tap a card
   for its detail.
2. **Habit detail**: log any of the last 4 days, 14-day dots per person, leaderboard with sorting,
   edit / delete for the habit's owner.
3. **Leaderboard**: choose a group; combined ranking across its habits, then habit by habit.
4. **Groups**: create and manage groups, share invite links, and create habits for a group.

The `+` button on the Habits tab adds a habit. Long-pressing it offers Expense / Task / Habit.

## Not in this version (easy follow-ups)

- Weekly-frequency habits ("4 times a week") and "less than" targets (screen time).
- Reminders and push notifications.
- Challenges with an end date and a winner.
- Reactions or nudges between friends.

## Testing

`supabase/tests/run-habits-tests.sh` runs the schema twice to prove it is safe to re-run, then checks
group membership, group-only habits, access controls, streaks and points on plain Postgres. No
Supabase project is needed:

```
PGHOST=localhost PGUSER=postgres supabase/tests/run-habits-tests.sh
```
