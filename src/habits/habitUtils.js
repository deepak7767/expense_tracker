// Pure helpers for the Habits module (no React, no network).

export const isoDate = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const todayISO = () => isoDate(new Date())

export function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number)
  return isoDate(new Date(year, month - 1, day + days))
}

// The last `count` calendar days ending today, oldest first.
export function lastDays(count, today = todayISO()) {
  return Array.from({ length: count }, (_, index) => addDays(today, index - (count - 1)))
}

// The calendar week holding `today`, Sunday to Saturday.
export function weekDays(today = todayISO()) {
  const [year, month, day] = today.split('-').map(Number)
  const weekday = new Date(year, month - 1, day).getDay()
  return Array.from({ length: 7 }, (_, index) => addDays(today, index - weekday))
}

export function weekdayLetter(iso) {
  const [year, month, day] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { weekday: 'narrow' }).format(new Date(year, month - 1, day))
}

export function dayLabel(iso, today = todayISO()) {
  if (iso === today) return 'Today'
  if (iso === addDays(today, -1)) return 'Yesterday'
  const [year, month, day] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

export const initials = (value) => (value || '?').split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()

export const HABIT_EMOJIS = ['🏃', '💧', '📚', '🧘', '🏋️', '🥗', '😴', '🚶', '✍️', '🎸', '🦷', '💊', '🚭', '📵', '💰', '❤️']

export const formatValue = (value) => {
  const number = Number(value) || 0
  return Number.isInteger(number) ? String(number) : String(Number(number.toFixed(2)))
}

// A round quick-add amount, about an eighth of the target: 8 → 1, 30 → 5, 8000 → 1000.
export function quickStep(target) {
  const raw = Number(target) / 8
  const power = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map((n) => n * power).find((n) => n >= raw)
}

export const isLimit = (habit) => habit.kind === 'number' && habit.goal === 'at_most'

// No entry is never "done", even for a limit.
export const isDone = (habit, value) => Number(value) > 0 && (isLimit(habit)
  ? Number(value) <= Number(habit.target)
  : Number(value) >= Number(habit.target))

// "6,500 / 8,000 steps" for measurable habits, "Done" / "Not yet" for yes/no.
export function progressText(habit, value) {
  if (habit.kind === 'check') return Number(value) >= 1 ? 'Done' : 'Not yet'
  const unit = habit.unit ? ` ${habit.unit}` : ''
  return `${Number(value || 0).toLocaleString('en-IN')} / ${Number(habit.target).toLocaleString('en-IN')}${unit}`
}

// The database accepts changes to logs this many days back.
export const EDITABLE_DAYS = 7

// Share of logged days (last 30) on which the goal was met. null until something is logged.
export const successRate = (row) => (row?.logged_30 ? Math.round((row.done_30 / row.logged_30) * 100) : null)

export const daysText = (count) => `${count} day${count === 1 ? '' : 's'}`

// Badges are derived from stats, so they can never drift out of sync with the logs.
export const BADGES = [
  { id: 'first', emoji: '🌱', label: 'First check-in', earned: (s) => s.total_done >= 1 },
  { id: 'streak7', emoji: '🔥', label: '7-day streak', earned: (s) => s.best_streak >= 7 },
  { id: 'streak30', emoji: '🏅', label: '30-day streak', earned: (s) => s.best_streak >= 30 },
  { id: 'streak100', emoji: '🏆', label: '100-day streak', earned: (s) => s.best_streak >= 100 },
  { id: 'streak365', emoji: '👑', label: '365-day streak', earned: (s) => s.best_streak >= 365 },
  { id: 'done50', emoji: '⭐', label: '50 days done', earned: (s) => s.total_done >= 50 },
  { id: 'done100', emoji: '💎', label: '100 days done', earned: (s) => s.total_done >= 100 },
]

export const badgesFor = (stats) => (stats ? BADGES.filter((badge) => badge.earned(stats)) : [])

export const SORTS = [
  { id: 'streak', label: 'Streak', compare: (a, b) => b.current_streak - a.current_streak || b.points - a.points || b.best_streak - a.best_streak },
  { id: 'points', label: 'Points', compare: (a, b) => b.points - a.points || b.current_streak - a.current_streak },
  { id: 'week', label: 'This week', compare: (a, b) => b.done_7 - a.done_7 || b.current_streak - a.current_streak || b.points - a.points },
]

// Rows with the same sort values share a rank, so a tie never crowns one person.
export function rankRows(rows, sortId = 'streak') {
  const sort = SORTS.find((item) => item.id === sortId) || SORTS[0]
  const sorted = [...rows].sort((a, b) => sort.compare(a, b) || String(a.member_id).localeCompare(String(b.member_id)))
  let rank = 0
  return sorted.map((row, index) => {
    if (index === 0 || sort.compare(sorted[index - 1], row) !== 0) rank = index + 1
    return { ...row, rank }
  })
}

// Combine per-habit stats into one row per member, for a group-wide leaderboard.
export function combineStats(statRows) {
  const byMember = new Map()
  for (const row of statRows) {
    const total = byMember.get(row.member_id) || {
      member_id: row.member_id, current_streak: 0, best_streak: 0, total_done: 0, done_7: 0, done_30: 0, logged_30: 0, points: 0,
    }
    total.current_streak = Math.max(total.current_streak, row.current_streak)
    total.best_streak = Math.max(total.best_streak, row.best_streak)
    total.total_done += row.total_done
    total.done_7 += row.done_7
    total.done_30 += row.done_30
    total.logged_30 += row.logged_30 || 0
    total.points += row.points
    byMember.set(row.member_id, total)
  }
  return [...byMember.values()]
}

export const GROUP_KINDS = {
  friends: { label: 'Group', emoji: '👥', hint: 'Up to 20 people' },
}
