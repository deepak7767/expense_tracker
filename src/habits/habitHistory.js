// Pure helpers for the progress stats of one habit (no React, no network).
import { addDays, isDone } from './habitUtils.js'

export const HISTORY_DAYS = 90

// One entry per day of the range, oldest first. value is null when nothing was logged.
// The range never starts before the habit did (its creation day, or an earlier backfilled log).
export function habitSeries(habit, logs, range, today, createdOn) {
  const byDate = new Map(logs.map((log) => [log.log_date, log.value]))
  const first = [createdOn, ...byDate.keys()].filter(Boolean).sort()[0] || today
  const start = [addDays(today, 1 - range), first].sort()[1]
  const days = []
  for (let date = start; date <= today; date = addDays(date, 1)) {
    const value = byDate.has(date) ? byDate.get(date) : null
    days.push({ date, value, done: value !== null && isDone(habit, value) })
  }
  return days
}

// Today only counts against you once something is logged for it.
export function summarise(habit, days, today) {
  const counted = days.filter((day) => day.date !== today || day.value !== null)
  const logged = days.filter((day) => day.value !== null)
  // 0 means "couldn't count", so it must not pull the average or lowest day down.
  const values = logged.map((day) => day.value).filter((value) => value > 0)
  const met = counted.filter((day) => day.done).length
  const total = values.reduce((sum, value) => sum + value, 0)
  return {
    met,
    counted: counted.length,
    rate: counted.length ? Math.round((met / counted.length) * 100) : null,
    total,
    average: values.length ? total / values.length : null,
    best: values.length ? (habit.goal === 'at_most' ? Math.min(...values) : Math.max(...values)) : null,
  }
}
