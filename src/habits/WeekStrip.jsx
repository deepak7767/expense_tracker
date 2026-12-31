import { isDone, isoDate, weekDays, weekdayLetter } from './habitUtils.js'
import { tick } from '../shared/motion.js'

const CIRCUMFERENCE = 2 * Math.PI * 15

// The habits that already existed on a date, plus any with an entry for it.
export function habitsOn(habits, date, hasLog) {
  return habits.filter((habit) => !habit.created_at || isoDate(new Date(habit.created_at)) <= date || hasLog(habit.id, date))
}

// This week, Sunday to Saturday. Each ring fills with the share of habits done that day.
export default function WeekStrip({ habits, today, selected, logValue, hasLog, onSelect }) {
  return (
    <div className="hb-weekstrip" role="group" aria-label="This week">
      {weekDays(today).map((date) => {
        const future = date > today
        const due = future ? [] : habitsOn(habits, date, hasLog)
        const done = due.filter((habit) => isDone(habit, logValue(habit.id, date))).length
        const share = due.length ? done / due.length : 0
        const day = Number(date.slice(8))
        return (
          <button
            type="button" key={date} disabled={future} aria-pressed={date === selected}
            aria-label={future ? `${date}, upcoming` : `${date}, ${done} of ${due.length} done`}
            className={`${date === selected ? 'on' : ''}${date === today ? ' today' : ''}${share === 1 ? ' full' : ''}`}
            onClick={() => { tick(); onSelect(date) }}
          >
            <span>{weekdayLetter(date)}</span>
            <span className="hb-ring">
              <svg viewBox="0 0 36 36" aria-hidden="true">
                <circle cx="18" cy="18" r="15" />
                {share > 0 && <circle className="fill" cx="18" cy="18" r="15" style={{ strokeDasharray: `${share * CIRCUMFERENCE} ${CIRCUMFERENCE}` }} />}
              </svg>
              <b>{day}</b>
            </span>
          </button>
        )
      })}
    </div>
  )
}
