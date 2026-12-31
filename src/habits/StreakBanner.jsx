import { useState } from 'react'
import { dayLabel } from './habitUtils.js'
import { tick } from '../shared/motion.js'

const PREVIEW = 3

// Past days still open to fill in, so a forgotten entry doesn't cost the streak.
export default function StreakBanner({ items, today, onLog, onOpenDay }) {
  const [all, setAll] = useState(false)
  const rows = items.flatMap(({ habit, streak, days }) => days.map((day) => ({ habit, streak, day })))
  if (!rows.length) return null
  const title = items.length === 1 ? `Your ${items[0].streak}-day streak is waiting` : `${items.length} streaks are waiting`

  return (
    <section className="hb-banner card" aria-label="Unlogged days">
      <h3><span aria-hidden="true">🔥 </span>{title}</h3>
      <p>That’s fine. Log what happened, done or missed, and your streak stays intact.</p>
      <ul>
        {rows.slice(0, all ? rows.length : PREVIEW).map(({ habit, day }) => (
          <li key={`${habit.id}|${day}`}>
            <span>
              <strong>{habit.emoji || '🎯'} {habit.title}</strong>
              <small>{dayLabel(day, today)}</small>
            </span>
            <button type="button" className="hb-quick" onClick={() => { tick(); if (habit.kind === 'check') onLog(habit, day, 1); else onOpenDay(habit, day) }}>
              {habit.kind === 'check' ? 'Did it' : 'Add amount'}
            </button>
            <button type="button" className="hb-quick miss" onClick={() => { tick(); onLog(habit, day, 0) }}>{habit.kind === 'check' ? 'Missed it' : 'Couldn’t count'}</button>
          </li>
        ))}
      </ul>
      {rows.length > PREVIEW && (
        <button type="button" className="hb-quick" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show ${rows.length - PREVIEW} more`}</button>
      )}
    </section>
  )
}
