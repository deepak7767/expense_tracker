import { useRef, useState } from 'react'
import { tick } from '../shared/motion.js'
import { dayLabel, formatValue, isoDate } from './habitUtils.js'
import { habitSeries, summarise } from './habitHistory.js'

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days']]
const W = 320, H = 170, LEFT = 34, RIGHT = 10, TOP = 12, BOTTOM = 22

const short = (value) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
const full = (value) => Number(formatValue(value)).toLocaleString('en-IN')
const dateText = (iso) => new Date(`${iso}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

export default function HabitStats({ habit, stat, logs, today }) {
  const [range, setRange] = useState(30)
  const [picked, setPicked] = useState('')
  const isNumber = habit.kind === 'number'
  const createdOn = habit.created_at ? isoDate(new Date(habit.created_at)) : today
  const days = habitSeries(habit, logs, range, today, createdOn)
  const sum = summarise(habit, days, today)
  const unit = habit.unit ? ` ${habit.unit}` : ''
  const active = days.find((day) => day.date === picked) || days[days.length - 1]

  const tiles = [
    ['Logging streak', `🔥 ${stat?.current_streak ?? 0}`],
    ['Best streak', `${stat?.best_streak ?? 0}`],
    ['Goal met', sum.rate === null ? '–' : `${sum.rate}%`, `${sum.met} of ${sum.counted} days`],
    ...(isNumber ? [
      ['Daily average', sum.average === null ? '–' : short(sum.average), 'on counted days'],
      [habit.goal === 'at_most' ? 'Lowest day' : 'Best day', sum.best === null ? '–' : short(sum.best)],
      ['Total', short(sum.total)],
    ] : [['Days done', `${stat?.total_done ?? 0}`, 'all time']]),
  ]

  return (
    <section className="hb-stats card" aria-label="Progress">
      <h3>Progress</h3>
      <div className="chips hb-ranges" role="radiogroup" aria-label="Period">
        {RANGES.map(([count, label]) => (
          <button type="button" key={count} role="radio" aria-checked={range === count} className={`chip${range === count ? ' on' : ''}`} onClick={() => { tick(); setRange(count); setPicked('') }}>{label}</button>
        ))}
      </div>

      <dl className="hb-tiles">
        {tiles.map(([label, value, hint]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd>{hint && <small>{hint}</small>}</div>
        ))}
      </dl>

      <p className="hb-readout" aria-live="polite">
        <strong>{dayLabel(active.date, today)}</strong>
        <span className={active.value === null ? '' : active.done ? 'met' : 'short'}>
          {active.value === null ? 'No entry' : isNumber && active.value === 0 ? 'Couldn’t count' : isNumber ? `${full(active.value)} / ${full(habit.target)}${unit}` : active.done ? 'Done' : 'Missed'}
        </span>
      </p>

      {isNumber
        ? <GoalChart habit={habit} days={days} active={active} onPick={setPicked} />
        : (
          <div className="hb-cal">
            {days.map((day) => (
              <button type="button" key={day.date} aria-label={`${dateText(day.date)}: ${day.value === null ? 'no entry' : day.done ? 'done' : 'missed'}`} className={`${day.value === null ? '' : day.done ? 'done' : 'part'}${day === active ? ' picked' : ''}`} onClick={() => { tick(); setPicked(day.date) }} />
            ))}
          </div>
        )}
    </section>
  )
}

// Actual value per day against the daily goal. Unlogged days leave a gap rather than a false zero.
function GoalChart({ habit, days, active, onPick }) {
  const max = Math.max(habit.target, ...days.map((day) => day.value ?? 0)) * 1.12
  const x = (index) => days.length === 1 ? (LEFT + W - RIGHT) / 2 : LEFT + (index / (days.length - 1)) * (W - LEFT - RIGHT)
  const y = (value) => TOP + (1 - value / max) * (H - TOP - BOTTOM)
  const path = days.map((day, index) => !day.value ? '' : `${index && days[index - 1].value ? 'L' : 'M'}${x(index)} ${y(day.value)}`).join(' ')
  const at = days.indexOf(active)
  const goalName = habit.goal === 'at_most' ? 'Limit' : 'Goal'

  const scrubbed = useRef('') // one tick per day crossed, not per pointer event

  function scrub(event) {
    if (event.type === 'pointermove' && event.pointerType === 'mouse' && !event.buttons) return
    const box = event.currentTarget.getBoundingClientRect()
    const position = ((event.clientX - box.left) / box.width) * W
    const index = Math.round(((position - LEFT) / (W - LEFT - RIGHT)) * (days.length - 1))
    const { date } = days[Math.max(0, Math.min(days.length - 1, index))]
    if (event.type === 'pointerdown' || date !== scrubbed.current) tick()
    scrubbed.current = date
    onPick(date)
  }

  return (
    <>
      <svg className="hb-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily values against the ${goalName.toLowerCase()} of ${full(habit.target)}`} onPointerDown={scrub} onPointerMove={scrub}>
        {[0, max / 1.12].map((tickValue, index) => (
          <g key={index}>
            <line className="grid" x1={LEFT} x2={W - RIGHT} y1={y(tickValue)} y2={y(tickValue)} />
            <text x={LEFT - 6} y={y(tickValue) + 3} textAnchor="end">{short(tickValue)}</text>
          </g>
        ))}
        <line className="goal" x1={LEFT} x2={W - RIGHT} y1={y(habit.target)} y2={y(habit.target)} />
        <line className="cursor" x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} />
        <path className="actual" d={path} />
        {days.map((day, index) => day.value !== null && (
          <circle key={day.date} className={day.done ? 'met' : 'short'} cx={x(index)} cy={y(day.value)} r={day === active ? 5 : days.length > 45 ? 2 : 3} />
        ))}
        <text x={LEFT} y={H - 6}>{dateText(days[0].date)}</text>
        {days.length > 1 && <text x={W - RIGHT} y={H - 6} textAnchor="end">{dateText(days[days.length - 1].date)}</text>}
      </svg>
      <p className="hb-key"><span className="line">Actual</span><span className="dash">{goalName} {full(habit.target)}{habit.unit ? ` ${habit.unit}` : ''}</span></p>
    </>
  )
}
