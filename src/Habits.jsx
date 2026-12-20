import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clearHabitLog, getHabitFriendIds, getHabitGroups, getHabitLogs, getHabitNetwork, getHabits, getHabitStats, removeHabitFriend, saveHabitLog,
} from './habitsDb.js'
import { GroupSheet, HabitDetailSheet, HabitFormSheet, InviteSheet, LeaderRow } from './HabitSheets.jsx'
import {
  GROUP_KINDS, SORTS, addDays, combineStats, formatValue, initials, isDone, lastDays, progressText, rankRows, todayISO, weekdayLetter,
} from './habitUtils.js'
import './Habits.css'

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

const TABS = [['today', 'Today'], ['board', 'Leaderboard'], ['friends', 'Friends']]

export default function Habits({ user, addToken, notice }) {
  const today = useToday()
  const [tab, setTab] = useState('today')
  const [data, setData] = useState({ habits: [], groups: [], friendIds: [], network: [], myLogs: [], stats: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [sheet, setSheet] = useState(null)
  const [boardGroupId, setBoardGroupId] = useState('')
  const [boardSort, setBoardSort] = useState('points')
  const loadCount = useRef(0)

  const flash = useCallback((text) => {
    setToast(text)
    window.setTimeout(() => setToast(''), 2200)
  }, [])

  const load = useCallback(async () => {
    const run = ++loadCount.current
    try {
      const [habits, groups, friendIds, network, myLogs, stats] = await Promise.all([
        getHabits(), getHabitGroups(), getHabitFriendIds(user.id), getHabitNetwork(),
        getHabitLogs({ since: addDays(today, -6), memberId: user.id }), getHabitStats(today),
      ])
      if (run !== loadCount.current) return
      setData({ habits, groups, friendIds, network, myLogs, stats })
      setError('')
    } catch (e) {
      if (run === loadCount.current) setError(e.message || 'Could not load habits')
    } finally {
      if (run === loadCount.current) setLoading(false)
    }
  }, [user.id, today])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (addToken > 0) setSheet({ type: 'new' }) }, [addToken])

  const names = useMemo(() => new Map(data.network.map((person) => [person.id, person.name])), [data.network])
  const friends = useMemo(() => data.friendIds.map((id) => ({ id, name: names.get(id) || 'Friend' })).sort((a, b) => a.name.localeCompare(b.name)), [data.friendIds, names])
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

  async function refreshStats() {
    try { const stats = await getHabitStats(today); setData((current) => ({ ...current, stats })) } catch (e) { setError(e.message || 'Could not refresh') }
  }

  // Optimistic: update the card at once, then confirm with the server.
  async function logToday(habit, value) {
    const key = (log) => log.habit_id === habit.id && log.log_date === today
    setData((current) => ({
      ...current,
      myLogs: value > 0
        ? [...current.myLogs.filter((log) => !key(log)), { habit_id: habit.id, member_id: user.id, log_date: today, value }]
        : current.myLogs.filter((log) => !key(log)),
    }))
    try {
      if (value > 0) await saveHabitLog(habit.id, user.id, today, value)
      else await clearHabitLog(habit.id, user.id, today)
      await refreshStats()
      if (value > 0 && isDone(habit, value)) flash('Nice — logged ✓')
    } catch (e) {
      setError(e.message || 'Could not save')
      load()
    }
  }

  const myStat = (habitId) => (statsByHabit.get(habitId) || []).find((row) => row.member_id === user.id)
  const sections = useMemo(() => {
    const personal = data.habits.filter((habit) => !habit.group_id)
    const grouped = data.groups
      .map((group) => ({ group, habits: data.habits.filter((habit) => habit.group_id === group.id) }))
      .filter((section) => section.habits.length > 0)
    return { personal, grouped }
  }, [data.habits, data.groups])

  const detailHabit = sheet?.type === 'detail' || sheet?.type === 'edit' ? data.habits.find((habit) => habit.id === sheet.habitId) : null
  const doneToday = data.habits.filter((habit) => isDone(habit, logValue(habit.id, today))).length

  function card(habit) {
    const rows = statsByHabit.get(habit.id) || []
    const mine = myStat(habit.id)
    const ranked = rankRows(rows, 'streak')
    const myRank = ranked.find((row) => row.member_id === user.id)
    const leader = ranked[0]
    const value = logValue(habit.id, today)
    return (
      <HabitCard
        key={habit.id} habit={habit} stat={mine} value={value} today={today}
        weekValue={(date) => logValue(habit.id, date)}
        standing={groupById.has(habit.group_id) && ranked.length > 1 && myRank
          ? (myRank.rank === 1
            ? (ranked.filter((row) => row.rank === 1).length === 1 ? 'You lead 🏁' : 'Tied for 1st')
            : `#${myRank.rank} of ${ranked.length} · ${names.get(leader.member_id) || 'Someone'} leads`)
          : ''}
        onSave={(next) => logToday(habit, next)}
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
      {notice && <p className={notice.startsWith('Friend added') ? 'invite-message' : 'error'} role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="chips hb-tabs" role="tablist" aria-label="Habits sections">
        {TABS.map(([id, label]) => (
          <button type="button" key={id} role="tab" aria-selected={tab === id} className={`chip${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {loading ? <p className="muted hb-empty" role="status">Loading habits…</p> : (
        <>
          {tab === 'today' && (
            <div className="hb-today">
              {data.habits.length > 0 && (
                <div className="hb-summary card">
                  <strong>{doneToday} of {data.habits.length}</strong>
                  <span>done today</span>
                  <span className="hb-meter" aria-hidden="true"><i style={{ width: `${(doneToday / data.habits.length) * 100}%` }} /></span>
                </div>
              )}
              {data.habits.length === 0 && (
                <div className="hb-empty card">
                  <span className="hb-empty-icon" aria-hidden="true">🌱</span>
                  <strong>Build your first habit</strong>
                  <p className="muted">Track something daily, alone or with your partner and friends, and watch the streaks grow.</p>
                  <button type="button" className="mini hb-primary" onClick={() => setSheet({ type: 'new' })}>Add a habit</button>
                </div>
              )}
              {sections.personal.length > 0 && <h3 className="hb-h3">Personal</h3>}
              {sections.personal.map(card)}
              {sections.grouped.map(({ group, habits }) => (
                <div key={group.id} className="hb-section">
                  <h3 className="hb-h3">{GROUP_KINDS[group.kind].emoji} {group.name}</h3>
                  {habits.map(card)}
                </div>
              ))}
            </div>
          )}

          {tab === 'board' && (
            <div className="hb-board">
              {data.groups.length === 0 ? (
                <div className="hb-empty card">
                  <span className="hb-empty-icon" aria-hidden="true">🏆</span>
                  <strong>Compete with someone</strong>
                  <p className="muted">Make a couple or friends group, add the same habit for everyone, and the leaderboard appears here.</p>
                  <button type="button" className="mini hb-primary" onClick={() => setTab('friends')}>Set up a group</button>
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
                            {boardRows.map((row) => <span key={row.member_id}>{row.member_id === user.id ? 'You' : names.get(row.member_id) || 'Someone'} · {row.points}</span>)}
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
                      <p className="muted hb-note">Streak is the longest current streak across the group's habits. “This week” counts completed habit-days out of {boardHabits.length * 7}.</p>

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

          {tab === 'friends' && (
            <div className="hb-friends">
              <section>
                <div className="hb-board-head">
                  <h3 className="hb-h3">Friends</h3>
                  <button type="button" className="mini" onClick={() => setSheet({ type: 'invite' })}>+ Invite</button>
                </div>
                {friends.length === 0 ? (
                  <p className="muted hb-note">No habit friends yet. Send an invite link to your partner or a friend. They create an account (or sign in) and you are connected.</p>
                ) : (
                  <ul className="hb-list card">
                    {friends.map((friend) => (
                      <li className="hb-item" key={friend.id}>
                        <span className="avatar hb-avatar" aria-hidden="true">{initials(friend.name)}</span>
                        <div className="hb-item-main"><strong>{friend.name}</strong></div>
                        <button type="button" className="mini ghost" onClick={async () => {
                          if (!window.confirm(`Remove ${friend.name}? You will both leave each other's groups.`)) return
                          try { await removeHabitFriend(friend.id); await load(); flash('Friend removed') } catch (e) { setError(e.message || 'Could not remove friend') }
                        }}>Remove</button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <div className="hb-board-head">
                  <h3 className="hb-h3">Groups</h3>
                  <button type="button" className="mini" onClick={() => setSheet({ type: 'group' })}>+ New group</button>
                </div>
                {data.groups.length === 0 ? (
                  <p className="muted hb-note">A group is where you compete. Make a couple group for you and your partner, or a friends group for a crew.</p>
                ) : (
                  <ul className="hb-list card">
                    {data.groups.map((group) => (
                      <li key={group.id}>
                        <button type="button" className="hb-item hb-item-btn" onClick={() => setSheet({ type: 'group', groupId: group.id })}>
                          <span className="hb-emoji-lg" aria-hidden="true">{GROUP_KINDS[group.kind].emoji}</span>
                          <span className="hb-item-main">
                            <strong>{group.name}</strong>
                            <small>{group.member_ids.map((id) => (id === user.id ? 'You' : names.get(id) || 'Someone')).join(', ')}</small>
                          </span>
                          <span aria-hidden="true">›</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </>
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
      {sheet?.type === 'invite' && <InviteSheet userId={user.id} onClose={() => setSheet(null)} />}
      {sheet?.type === 'group' && (
        <GroupSheet
          group={groupById.get(sheet.groupId)} friends={friends} names={names} userId={user.id}
          onClose={() => setSheet(null)}
          onChanged={async (text) => { await load(); if (text) flash(text) }}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </section>
  )
}

// One habit on the Today tab --------------------------------------------------------------------------------------
function HabitCard({ habit, stat, value, today, weekValue, standing, onSave, onOpen }) {
  const [draft, setDraft] = useState(value ? formatValue(value) : '')
  useEffect(() => { setDraft(value ? formatValue(value) : '') }, [value])
  const done = isDone(habit, value)
  const streak = stat?.current_streak ?? 0
  const days = lastDays(7, today)
  const percent = Math.min(100, (Number(value) / habit.target) * 100)

  return (
    <article className={`hb-card card${done ? ' is-done' : ''}`}>
      <button type="button" className="hb-card-head" onClick={onOpen} aria-label={`${habit.title}, open details`}>
        <span className="hb-emoji-lg" aria-hidden="true">{habit.emoji || '🎯'}</span>
        <span className="hb-card-title">
          <strong>{habit.title}</strong>
          <small>{habit.kind === 'number' ? progressText(habit, value) : done ? 'Done today' : 'Not done yet'}{standing ? ` · ${standing}` : ''}</small>
        </span>
        <span className={`hb-streak${streak > 0 ? ' lit' : ''}`} title="Current streak">🔥 {streak}</span>
      </button>

      <div className="hb-card-body">
        <span className="hb-week" aria-label="Last 7 days">
          {days.map((date) => {
            const dayValue = weekValue(date)
            const state = dayValue > 0 ? (isDone(habit, dayValue) ? ' done' : ' part') : ''
            return <span key={date} className={`hb-day${state}${date === today ? ' today' : ''}`}><i />{weekdayLetter(date)}</span>
          })}
        </span>

        {habit.kind === 'check' ? (
          <button type="button" className={`hb-check${done ? ' on' : ''}`} aria-pressed={done} aria-label={done ? `Undo ${habit.title}` : `Mark ${habit.title} done`} onClick={() => onSave(done ? 0 : 1)}>
            {done ? '✓' : ''}
          </button>
        ) : (
          <form className="hb-number" onSubmit={(event) => { event.preventDefault(); const next = Number(draft); if (draft === '') onSave(0); else if (next >= 0) onSave(next) }}>
            <input aria-label={`${habit.title} today`} inputMode="decimal" value={draft} placeholder={formatValue(habit.target)} onChange={(event) => setDraft(event.target.value.replace(/[^0-9.]/g, ''))} />
            <button type="submit" className="mini" disabled={draft === formatValue(value) || (draft === '' && !value)}>Save</button>
          </form>
        )}
      </div>
      {habit.kind === 'number' && <span className="hb-meter" aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>}
    </article>
  )
}
