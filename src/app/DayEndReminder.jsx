import { useEffect, useState } from 'react'
import { getTasks } from '../shared/db.js'
import { DAY_ACTIVITY } from '../shared/dayActivity.js'
import { getHabitLogs, getHabits } from '../habits/habitsDb.js'

const REMIND_FROM_HOUR = 21 // 9 PM local time, until midnight

const localDay = (value) => {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
const storageKey = (userId) => `spendly:dayEndDismissed:${userId}`
const readDismissed = (userId) => {
  try { return localStorage.getItem(storageKey(userId)) || '' } catch { return '' }
}

async function findPending(userId, today) {
  const [habits, logs, tasks] = await Promise.all([
    getHabits(), getHabitLogs({ since: today, memberId: userId }), getTasks(),
  ])
  const mine = tasks.filter((task) => (task.assignee_id || task.created_by) === userId)
  const touchedToday = mine.some((task) => [task.created_at, task.completed_at, task.updated_at]
    .some((at) => at && localDay(at) === today))
  return {
    habits: habits.length > 0 && !logs.some((log) => log.log_date === today),
    tasks: mine.some((task) => !task.is_done) && !touchedToday,
  }
}

export default function DayEndReminder({ userId, activeView, onOpen }) {
  const [pending, setPending] = useState(null)
  const [dismissedOn, setDismissedOn] = useState(() => readDismissed(userId))

  useEffect(() => {
    let active = true
    let run = 0
    async function check() {
      const current = ++run
      const now = new Date()
      if (now.getHours() < REMIND_FROM_HOUR) { setPending(null); return }
      const day = localDay(now)
      try {
        const result = await findPending(userId, day)
        if (active && current === run) setPending({ ...result, day })
      } catch { /* A reminder is optional; the screens report their own load errors. */ }
    }
    check()
    const timer = window.setInterval(check, 60000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener(DAY_ACTIVITY, check)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener(DAY_ACTIVITY, check)
    }
  }, [userId, activeView])

  if (!pending || pending.day !== localDay(new Date()) || dismissedOn === pending.day) return null
  if (!pending.habits && !pending.tasks) return null

  const what = [pending.habits && 'habits', pending.tasks && 'tasks'].filter(Boolean).join(' and ')
  function dismiss() {
    try { localStorage.setItem(storageKey(userId), pending.day) } catch { /* Storage is optional. */ }
    setDismissedOn(pending.day)
  }

  return (
    <aside className="day-end" role="alert">
      <span className="day-end-icon" aria-hidden="true">🌙</span>
      <div>
        <strong>The day is ending</strong>
        <p>Please update your {what}.</p>
      </div>
      <button type="button" className="day-end-close" onClick={dismiss} aria-label="Dismiss for today">×</button>
      <div className="day-end-actions">
        {pending.habits && <button type="button" onClick={() => onOpen('habits')}>Update habits</button>}
        {pending.tasks && <button type="button" onClick={() => onOpen('reminders')}>Update tasks</button>}
      </div>
    </aside>
  )
}
