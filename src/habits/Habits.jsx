import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clearHabitLog, getHabitGroups, getHabitLogs, getHabitNetwork, getHabits, getHabitStats, saveHabitLog,
} from './habitsDb.js'
import { GroupInviteSheet, GroupSheet, HabitDetailSheet, HabitFormSheet, LeaderRow } from './HabitSheets.jsx'
import {
  EDITABLE_DAYS, GROUP_KINDS, SORTS, addDays, daysText, successRate, combineStats, formatValue, initials, isDone, isLimit, dayLabel, lastDays, progressText, quickStep, rankRows, todayISO, weekdayLetter,
} from './habitUtils.js'
import './Habits.css'
import StreakFlame from './StreakFlame.jsx'
import WeekStrip, { habitsOn } from './WeekStrip.jsx'
import StreakBanner from './StreakBanner.jsx'
import StreakHelp from './StreakHelp.jsx'
import Toast from '../shared/Toast.jsx'
import { tick } from '../shared/motion.js'

// Keeps "today" correct if the app stays open past midnight.
function useToday() {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const refresh = () => setToday(todayISO())
    const timer = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [])
  return today
}

const TABS = [['today', 'Today'], ['board', 'Leaderboard']]
// Last loaded data, so coming back to Habits shows it at once while it refreshes.
let cache = null

export default function Habits({ user, addToken, onAddHandled, notice }) {
  const today = useToday()
  const [tab, setTab] = useState('today')
  const [pickedDate, setPickedDate] = useState('') // '' follows today
  const [data, setData] = useState(() => (cache?.key === `${user.id}|${today}` ? cache.data : { habits: [], groups: [], network: [], myLogs: [], stats: [] }))
  const [loading, setLoading] = useState(() => cache?.key !== `${user.id}|${today}`)
  const [direction, setDirection] = useState(0) // which way the next section slides in
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [sheet, setSheet] = useState(null)
  const [boardGroupId, setBoardGroupId] = useState('')
  const [boardSort, setBoardSort] = useState('points')
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set())
  const loadCount = useRef(0)
  const toastTimer = useRef(0)
  const swipeOrigin = useRef(null)

  // Swipe left or right to move between sections. Buttons are allowed as a starting point
  // because habit cards fill most of the screen; a drag does not fire their click.
  function startTabSwipe(event) {
    if (event.pointerType !== 'touch' || event.target.closest('input, select, textarea, .hb-weekstrip, .hb-groups, .hb-sorts')) return
    swipeOrigin.current = { x: event.clientX, y: event.clientY }
  }

  function finishTabSwipe(event) {
    const origin = swipeOrigin.current
    swipeOrigin.current = null
    if (!origin || event.pointerType !== 'touch') return
    const deltaX = event.clientX - origin.x
    const deltaY = event.clientY - origin.y
    if (Math.abs(deltaX) < 55 || Math.abs(deltaX) <= Math.abs(deltaY)) return

    const ids = TABS.map(([id]) => id)
    const nextIndex = Math.max(0, Math.min(ids.length - 1, ids.indexOf(tab) + (deltaX < 0 ? 1 : -1)))
    goTo(ids[nextIndex])
  }

  function goTo(next) {
    if (next === tab) return
    setDirection(TABS.findIndex(([id]) => id === next) > TABS.findIndex(([id]) => id === tab) ? 1 : -1)
    setTab(next)
  }

  const flash = useCallback((text) => {
    setToast(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2200)
  }, [])
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const load = useCallback(async () => {
    const run = ++loadCount.current
    try {
      const [habits, groups, network, myLogs, stats] = await Promise.all([
        getHabits(), getHabitGroups(), getHabitNetwork(),
        getHabitLogs({ since: addDays(today, -EDITABLE_DAYS), memberId: user.id }), getHabitStats(today),
      ])
      if (run !== loadCount.current) return
      setData({ habits, groups, network, myLogs, stats })
      setError('')
    } catch (e) {
      if (run === loadCount.current) setError(e.message || 'Could not load habits')
    } finally {
      if (run === loadCount.current) setLoading(false)
    }
  }, [user.id, today])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (!loading) cache = { key: `${user.id}|${today}`, data } }, [data, loading, user.id, today])
  // Handle each "+" press once, and only after habits have loaded.
  useEffect(() => {
    if (!addToken || loading) return
    if (!error) setSheet({ type: 'new', groupId: '' })
    onAddHandled()
  }, [addToken, loading])

  const names = useMemo(() => new Map(data.network.map((person) => [person.id, person.name])), [data.network])
  const groupById = useMemo(() => new Map(data.groups.map((group) => [group.id, group])), [data.groups])
  const statsByHabit = useMemo(() => {
    const map = new Map()
    for (const row of data.stats) map.set(row.habit_id, [...(map.get(row.habit_id) || []), row])
    return map
  }, [data.stats])
  const logValue = useMemo(() => {
    const map = new Map(data.myLogs.map((log) => [`${log.habit_id}|${log.log_date}`, log.value]))
    return (habitId, date) => map.get(`${habitId}|${date}`) ?? 0
  }, [data.myLogs])

  // A stored 0 means "missed"; no row at all means "not logged yet".
  const missedDays = useMemo(() => new Set(data.myLogs.filter((log) => log.value === 0).map((log) => `${log.habit_id}|${log.log_date}`)), [data.myLogs])

  const date = pickedDate && pickedDate < today ? pickedDate : today
  const isToday = date === today
  const readOnly = date < addDays(today, -EDITABLE_DAYS)
  const hasLog = (habitId, day) => logValue(habitId, day) > 0 || missedDays.has(`${habitId}|${day}`)

  async function refreshStats() {
    try { const stats = await getHabitStats(today); setData((current) => ({ ...current, stats })) } catch (e) { setError(e.message || 'Could not refresh') }
  }

  // Optimistic: update the card at once, then confirm with the server. null clears the day.
  async function logDay(habit, date, value) {
    const key = (log) => log.habit_id === habit.id && log.log_date === date
    const previous = data.myLogs.find(key)
    setData((current) => ({
      ...current,
      myLogs: value !== null
        ? [...current.myLogs.filter((log) => !key(log)), { habit_id: habit.id, member_id: user.id, log_date: date, value }]
        : current.myLogs.filter((log) => !key(log)),
    }))
    try {
      if (value !== null) await saveHabitLog(habit.id, user.id, date, value)
      else await clearHabitLog(habit.id, user.id, date)
      await refreshStats()
      if (isDone(habit, value)) flash({ title: 'Nice, logged', detail: habit.title })
      else if (value === 0) flash({ title: 'Logged. Honesty keeps your streak alive.', detail: habit.title, tone: 'neutral' })
    } catch (e) {
      // Put the old value back even if the reload also fails (e.g. offline).
      setData((current) => ({
        ...current,
        myLogs: [...current.myLogs.filter((log) => !key(log)), ...(previous ? [previous] : [])],
      }))
      await load() // load() clears the error, so report the failure after it
      const message = `Not saved: ${e.message || 'please try again'}`
      setError(message)
      flash({ title: message, tone: 'warning' })
    }
  }

  const myStat = (habitId) => (statsByHabit.get(habitId) || []).find((row) => row.member_id === user.id)
  const sections = useMemo(() => {
    const grouped = data.groups
      .map((group) => ({ group, habits: data.habits.filter((habit) => habit.group_id === group.id) }))
    return grouped
  }, [data.habits, data.groups])

  const dayHabits = habitsOn(data.habits, date, hasLog)
  const personal = dayHabits.filter((habit) => !habit.group_id)
  const todaySections = [
    ...(personal.length ? [{ id: 'me', label: 'Just me', habits: personal }] : []),
    ...sections.map(({ group, habits }) => ({ id: group.id, label: group.name, habits: habits.filter((habit) => dayHabits.includes(habit)) })),
  ]
  const toggleSection = (id) => setCollapsedGroups((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const detailHabit = sheet?.type === 'detail' || sheet?.type === 'edit' ? data.habits.find((habit) => habit.id === sheet.habitId) : null
  const doneCount = dayHabits.filter((habit) => isDone(habit, logValue(habit.id, date))).length

  // My streaks that have unlogged past days which can still be filled in.
  const waiting = data.habits.flatMap((habit) => {
    const stat = myStat(habit.id)
    const days = (stat?.missing_days || []).filter((day) => day >= addDays(today, -EDITABLE_DAYS) && !hasLog(habit.id, day))
    return stat?.current_streak && days.length ? [{ habit, streak: stat.current_streak, days }] : []
  })

  // A number habit needs an amount, so show its card on that day.
  function openDay(habit, day) {
    setPickedDate(day)
    setCollapsedGroups((current) => new Set([...current].filter((id) => id !== (habit.group_id || 'me'))))
    window.setTimeout(() => document.getElementById(`hb-habit-${habit.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60)
  }

  function card(habit) {
    const rows = statsByHabit.get(habit.id) || []
    const mine = myStat(habit.id)
    const ranked = rankRows(rows, 'streak')
    const myRank = ranked.find((row) => row.member_id === user.id)
    const leader = ranked[0]
    const value = logValue(habit.id, date)
    return (
      <HabitCard
        key={`${habit.id}|${date}`} habit={habit} stat={mine} waiting={waiting.some((item) => item.habit.id === habit.id)} value={value} today={today} date={date} readOnly={readOnly}
        weekValue={(day) => logValue(habit.id, day)}
        isMissed={(day) => missedDays.has(`${habit.id}|${day}`)}
        standing={groupById.has(habit.group_id) && ranked.length > 1 && myRank
          ? (myRank.rank === 1
            ? (ranked.filter((row) => row.rank === 1).length === 1 ? 'You lead\u00a0🏁' : 'Tied for 1st')
            : `#${myRank.rank} of ${ranked.length} · ${names.get(leader.member_id) || 'Someone'} leads`)
          : ''}
        onSave={(next) => logDay(habit, date, next)}
        onOpen={() => setSheet({ type: 'detail', habitId: habit.id })}
      />
    )
  }

  // Leaderboard tab -------------------------------------------------------------------------------------
  const boardGroup = groupById.get(boardGroupId) || data.groups[0]
  const boardHabits = boardGroup ? data.habits.filter((habit) => habit.group_id === boardGroup.id) : []
  const boardRows = boardGroup
    ? rankRows(combineStats(boardHabits.flatMap((habit) => (statsByHabit.get(habit.id) || []).filter((row) => boardGroup.member_ids.includes(row.member_id)))), boardSort)
    : []
  const totalPoints = boardRows.reduce((sum, row) => sum + row.points, 0)

  return (
    <section className="hb-page" aria-label="Habits">
      {notice && <p className={notice.startsWith('Group invite accepted') ? 'invite-message' : 'error'} role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="chips hb-tabs" role="tablist" aria-label="Habits sections">
        <span className="hb-thumb" aria-hidden="true" style={{ transform: `translateX(${TABS.findIndex(([id]) => id === tab) * 100}%)` }} />
        {TABS.map(([id, label]) => (
          <button type="button" key={id} role="tab" aria-selected={tab === id} className={`chip${tab === id ? ' on' : ''}`} onClick={() => goTo(id)}>{label}</button>
        ))}
      </div>

      {loading ? (
        <div className="hb-skeleton" role="status" aria-label="Loading habits"><i /><i /><i /></div>
      ) : (
        <div className="hb-swipe-area" onPointerDown={startTabSwipe} onPointerUp={finishTabSwipe} onPointerCancel={() => { swipeOrigin.current = null }}>
          <div key={tab} className={`hb-pane${direction > 0 ? ' from-right' : direction < 0 ? ' from-left' : ''}`}>
          {tab === 'today' && (
            <div className="hb-today">
              <StreakBanner items={waiting} today={today} onLog={(habit, day, value) => logDay(habit, day, value)} onOpenDay={openDay} />
              {data.habits.length > 0 && (
                <>
                  <WeekStrip habits={data.habits} today={today} selected={date} logValue={logValue} hasLog={hasLog} onSelect={setPickedDate} />
                  <div className="hb-summary card">
                    <strong>{doneCount} of {dayHabits.length}</strong>
                    <span>done {isToday ? 'today' : `· ${dayLabel(date, today)}`}{readOnly ? ' · view only' : ''}</span>
                    <span className="hb-meter" aria-hidden="true"><i style={{ width: `${dayHabits.length ? (doneCount / dayHabits.length) * 100 : 0}%` }} /></span>
                  </div>
                  <StreakHelp />
                </>
              )}
              {data.habits.length === 0 && (
                <div className="hb-empty card">
                  <span className="hb-empty-icon" aria-hidden="true">🌱</span>
                  <strong>Build your first habit</strong>
                  <p className="muted">Keep it to yourself, or share it with a group and compete.</p>
                  <button type="button" className="mini hb-primary" onClick={() => setSheet({ type: 'new', groupId: '' })}>Add a habit</button>
                </div>
              )}
              {todaySections.map(({ id, label, habits }) => {
                const open = !collapsedGroups.has(id)
                const complete = habits.filter((habit) => isDone(habit, logValue(habit.id, date))).length
                const group = groupById.get(id) // undefined for "Just me"
                const count = <span className={`hb-section-count${habits.length && complete === habits.length ? ' all' : ''}`}>{complete}/{habits.length} done</span>
                return (
                  <div key={id} className="hb-section">
                    {group ? (
                      <div className="hb-section-head">
                        <button type="button" className="hb-section-toggle hb-fold-button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} onClick={() => toggleSection(id)}>
                          <i className="hb-chevron" aria-hidden="true" />
                        </button>
                        <button type="button" className="hb-section-toggle" aria-label={`${label} settings`} onClick={() => setSheet({ type: 'group', groupId: id })}>
                          <span className="hb-section-name">{GROUP_KINDS[group.kind].emoji} {label} <span className="hb-section-more" aria-hidden="true">›</span></span>
                          {count}
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="hb-section-toggle" aria-expanded={open} onClick={() => toggleSection(id)}>
                        <i className="hb-chevron" aria-hidden="true" />
                        <span className="hb-section-name">{label}</span>
                        {count}
                      </button>
                    )}
                    <div className={`hb-fold${open ? ' open' : ''}`}>
                      <div>
                        {habits.map(card)}
                        {habits.length === 0 && <button type="button" className="hb-add-row" onClick={() => setSheet({ type: 'new', groupId: id })}>+ Add a group habit</button>}
                      </div>
                    </div>
                  </div>
                )
              })}
              <button type="button" className="hb-add-row" onClick={() => setSheet({ type: 'group' })}>+ New group</button>
            </div>
          )}

          {tab === 'board' && (
            <div className="hb-board">
              {data.groups.length === 0 ? (
                <div className="hb-empty card">
                  <span className="hb-empty-icon" aria-hidden="true">🏆</span>
                  <strong>Create a group to get started</strong>
                  <p className="muted">Create a group, share its invite link, and track the same habits together.</p>
                  <button type="button" className="mini hb-primary" onClick={() => setSheet({ type: 'group' })}>Set up a group</button>
                </div>
              ) : (
                <>
                  <div className="chips hb-groups" role="tablist" aria-label="Group">
                    {data.groups.map((group) => (
                      <button type="button" key={group.id} role="tab" aria-selected={boardGroup?.id === group.id} className={`chip pick${boardGroup?.id === group.id ? ' on' : ''}`} onClick={() => setBoardGroupId(group.id)}>
                        {GROUP_KINDS[group.kind].emoji} {group.name}
                      </button>
                    ))}
                  </div>

                  {boardHabits.length === 0 ? (
                    <div className="hb-empty card">
                      <strong>No habits in {boardGroup.name} yet</strong>
                      <p className="muted">Add one and everyone in the group will track it.</p>
                      <button type="button" className="mini hb-primary" onClick={() => setSheet({ type: 'new', groupId: boardGroup.id })}>Add a group habit</button>
                    </div>
                  ) : (
                    <>
                      {boardRows.length === 2 && totalPoints > 0 && (
                        <div className="card hb-versus" aria-label="Head to head by points">
                          <div className="hb-versus-names">
                            {boardRows.map((row) => (
                              <span key={row.member_id}>
                                <em>{row.member_id === user.id ? 'You' : names.get(row.member_id) || 'Someone'}</em>
                                <b>{row.points} pts</b>
                              </span>
                            ))}
                          </div>
                          <div className="hb-versus-bar" aria-hidden="true">
                            <i style={{ width: `${(boardRows[0].points / totalPoints) * 100}%` }} />
                          </div>
                        </div>
                      )}
                      <div className="hb-board-head">
                        <h3 className="hb-h3">All habits together</h3>
                        <div className="chips hb-sorts" role="radiogroup" aria-label="Sort by">
                          {SORTS.map((item) => (
                            <button type="button" key={item.id} role="radio" aria-checked={boardSort === item.id} className={`chip pick${boardSort === item.id ? ' on' : ''}`} onClick={() => setBoardSort(item.id)}>{item.label}</button>
                          ))}
                        </div>
                      </div>
                      <ul className="hb-leaders card">
                        {boardRows.map((row) => (
                          <LeaderRow key={row.member_id} row={row} weekMax={boardHabits.length * 7} name={names.get(row.member_id) || 'Someone'} isMe={row.member_id === user.id} />
                        ))}
                      </ul>
                      <p className="muted hb-note">Streak counts days logged (longest across the group's habits). Points come only from days achieved. “This week” ranks completed habit-days out of {boardHabits.length * 7}.</p>
                      <StreakHelp />

                      <h3 className="hb-h3">Habit by habit</h3>
                      {boardHabits.map((habit) => {
                        const ranked = rankRows((statsByHabit.get(habit.id) || []).filter((row) => boardGroup.member_ids.includes(row.member_id)), 'streak')
                        return (
                          <button type="button" key={habit.id} className="hb-mini card" onClick={() => setSheet({ type: 'detail', habitId: habit.id })}>
                            <span className="hb-emoji-lg" aria-hidden="true">{habit.emoji || '🎯'}</span>
                            <span className="hb-mini-main">
                              <strong>{habit.title}</strong>
                              <small>{ranked.slice(0, 3).map((row) => `${row.member_id === user.id ? 'You' : names.get(row.member_id) || 'Someone'} 🔥${row.current_streak}`).join('  ·  ')}</small>
                            </span>
                            <span aria-hidden="true">›</span>
                          </button>
                        )
                      })}
                    </>
                  )}
                </>
              )}
            </div>
          )}

          </div>
        </div>
      )}

      {sheet?.type === 'new' && (
        <HabitFormSheet groups={data.groups} defaultGroupId={sheet.groupId} onClose={() => setSheet(null)} onSaved={(text) => { setSheet(null); flash(text); load() }} />
      )}
      {sheet?.type === 'edit' && detailHabit && (
        <HabitFormSheet habit={detailHabit} groups={data.groups} onClose={() => setSheet({ type: 'detail', habitId: detailHabit.id })} onSaved={(text) => { setSheet({ type: 'detail', habitId: detailHabit.id }); flash(text); load() }} />
      )}
      {sheet?.type === 'detail' && detailHabit && (
        <HabitDetailSheet
          habit={detailHabit} group={groupById.get(detailHabit.group_id)} rows={statsByHabit.get(detailHabit.id) || []}
          names={names} userId={user.id} onClose={() => setSheet(null)} onChanged={load}
          onEdit={() => setSheet({ type: 'edit', habitId: detailHabit.id })}
          onDeleted={() => { setSheet(null); flash('Habit deleted'); load() }}
        />
      )}
      {sheet?.type === 'group' && (
        <GroupSheet
          group={groupById.get(sheet.groupId)} names={names} userId={user.id}
          onClose={() => setSheet(null)}
          onShareLink={() => setSheet({ type: 'groupInvite', groupId: sheet.groupId })}
          onChanged={async (text) => {
            await load()
            if (text === 'Group created') goTo('today')
            if (text) flash(text)
          }}
        />
      )}
      {sheet?.type === 'groupInvite' && (
        <GroupInviteSheet
          group={groupById.get(sheet.groupId)}
          onClose={() => setSheet({ type: 'group', groupId: sheet.groupId })}
        />
      )}
      <Toast toast={toast} />
    </section>
  )
}

// One habit on the Today tab --------------------------------------------------------------------------------------
function HabitCard({ habit, stat, waiting, value, today, date, readOnly, weekValue, isMissed, standing, onSave, onOpen }) {
  const [draft, setDraft] = useState('') // a custom amount to add
  const [custom, setCustom] = useState(false)
  const done = isDone(habit, value)
  const missed = habit.kind === 'check' && isMissed(date)
  const skipped = habit.kind === 'number' && isMissed(date) // logged, but no count
  const onDay = date === today ? ' today' : ''
  const tapTimer = useRef(0)
  const [pressed, setPressed] = useState(false) // instant feedback while waiting for a second tap
  const [burst, setBurst] = useState(false) // celebrate only a change made just now
  useEffect(() => () => window.clearTimeout(tapTimer.current), [])

  // One tap marks done (or clears the day); two quick taps mark it missed. The single tap
  // waits briefly so that a double tap doesn't save "done" first.
  function tapCheck() {
    tick()
    if (tapTimer.current) {
      window.clearTimeout(tapTimer.current)
      tapTimer.current = 0
      setPressed(false)
      setBurst(false)
      if (!missed) onSave(0)
      return
    }
    setPressed(true)
    tapTimer.current = window.setTimeout(() => {
      tapTimer.current = 0
      setPressed(false)
      setBurst(!done && !missed)
      onSave(done || missed ? null : 1)
    }, 300)
  }
  const streak = stat?.current_streak ?? 0
  const days = lastDays(7, today)
  const isNumber = habit.kind === 'number'
  const rate = successRate(stat)
  const step = isNumber ? quickStep(habit.target) : 1
  const add = (amount) => onSave(Math.max(0, Math.round((Number(value) + amount) * 100) / 100) || null)
  const percent = Math.min(100, (Number(value) / habit.target) * 100)
  const left = Math.max(0, habit.target - Number(value))

  return (
    <article id={`hb-habit-${habit.id}`} className={`hb-card card${done ? ' is-done' : ''}`}>
      <button type="button" className="hb-card-head" onClick={onOpen} aria-label={`${habit.title}, open details`}>
        <span className="hb-emoji-lg" aria-hidden="true">{habit.emoji || '🎯'}</span>
        <span className="hb-card-title">
          <strong>{habit.title}</strong>
          <small>{skipped ? `Couldn’t count${onDay}` : habit.kind === 'number' ? `${progressText(habit, value)}${isLimit(habit)
            ? (Number(value) > habit.target ? ` · ${formatValue(value - habit.target)} over` : ` · limit`)
            : left ? ` · ${left.toLocaleString('en-IN')} to go` : ''}` : done ? `Done${onDay}` : missed ? `Missed${onDay}` : date === today ? 'Not done yet' : 'Not done'}{standing ? ` · ${standing}` : ''}</small>
        </span>
        <StreakFlame streak={streak} waiting={waiting} />
      </button>

      <div className="hb-card-body">
        <span className="hb-week" aria-label="Last 7 days">
          {days.map((day) => {
            const dayValue = weekValue(day)
            // Green: achieved. Red: missed. Amber: today, still in progress.
            const state = isDone(habit, dayValue) ? ' done' : isMissed(day) ? ' part' : dayValue > 0 ? (day === today ? ' going' : ' part') : ''
            return <span key={day} className={`hb-day${state}${day === date ? ' today' : ''}`}><i />{weekdayLetter(day)}</span>
          })}
        </span>

        {!isNumber && (
          <button
            type="button" className={`hb-check${done ? ' on' : ''}${missed ? ' miss' : ''}${pressed ? ' pressed' : ''}${burst && done ? ' burst' : ''}`} onClick={tapCheck} disabled={readOnly}
            aria-label={done || missed ? `Clear ${habit.title}` : `Mark ${habit.title} done. Double tap to mark missed`}
            title="Tap: done. Double tap: missed."
          >
            {(done || missed) && <span key={done ? 'done' : 'missed'} className="hb-mark">{done ? '✓' : '✕'}</span>}
          </button>
        )}
      </div>

      {streak > 0 && (
        <p className="hb-rate">{daysText(streak)} logged{rate === null ? '' : ` · ${rate}% achieved (30 days)`}</p>
      )}

      {isNumber && (
        <fieldset className="hb-entry" disabled={readOnly}>
          <span className={`hb-meter hb-progress${isLimit(habit) && value > habit.target ? ' over' : ''}`} aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
          {custom ? (
            <form className="hb-custom" onSubmit={(event) => {
              event.preventDefault()
              if (!(Number(draft) > 0)) return
              add(Number(draft))
              setDraft('')
              setCustom(false)
            }}>
              <input autoFocus inputMode="decimal" aria-label={`Amount to add to ${habit.title}`} value={draft} placeholder={`Amount${habit.unit ? ` in ${habit.unit}` : ''}`} onChange={(event) => setDraft(event.target.value.replace(/[^0-9.]/g, ''))} />
              <button type="submit" className="mini" disabled={!(Number(draft) > 0)}>Add</button>
              <button type="button" className="hb-quick hb-quick-icon" aria-label="Cancel" onClick={() => { setDraft(''); setCustom(false) }}>×</button>
            </form>
          ) : (
            <div className="hb-quick-row">
              <button type="button" className="hb-quick hb-quick-icon" aria-label={`Subtract ${formatValue(step)}`} disabled={!value} onClick={() => add(-step)}>−</button>
              <button type="button" className="hb-quick" onClick={() => add(step)}>+{step.toLocaleString('en-IN')}</button>
              <button type="button" className="hb-quick" onClick={() => add(step * 2)}>+{(step * 2).toLocaleString('en-IN')}</button>
              <button type="button" className="hb-quick" onClick={() => setCustom(true)}>Other</button>
            </div>
          )}
          {(skipped || !value) && !custom && (
            <button type="button" className={`hb-skip${skipped ? ' on' : ''}`} aria-pressed={skipped} onClick={() => { tick(); onSave(skipped ? null : 0) }}>
              {skipped ? '✕ Marked as couldn’t count · Undo' : `Couldn’t count ${date === today ? 'today' : 'this day'}`}
            </button>
          )}
        </fieldset>
      )}
    </article>
  )
}
