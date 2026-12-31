import { useEffect, useMemo, useState } from 'react'
import {
  clearHabitLog, createHabit, createHabitGroup, createHabitGroupInvite, deleteHabit,
  deleteHabitGroup, getHabitGroupInvites, getHabitLogs, removeHabitGroupMember, renameHabitGroup,
  revokeHabitGroupInvite, saveHabitLog, updateHabit,
} from './habitsDb.js'
import {
  EDITABLE_DAYS, successRate,
  GROUP_KINDS, HABIT_EMOJIS, SORTS, addDays, badgesFor, dayLabel, formatValue, initials, isDone, lastDays, rankRows, todayISO,
} from './habitUtils.js'
import HabitStats from './HabitStats.jsx'
import { HISTORY_DAYS } from './habitHistory.js'

function useSheetScrollLock() {
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])
}

function Sheet({ title, labelId, onClose, children, titleActions }) {
  useSheetScrollLock()
  return (
    <div className="backdrop" onClick={onClose}>
      <section className="sheet hb-sheet" role="dialog" aria-modal="true" aria-labelledby={labelId} onClick={(event) => event.stopPropagation()}>
        <div className="grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id={labelId}>{title}</h2>
          {titleActions}
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </section>
    </div>
  )
}

// New habit / edit habit ---------------------------------------------------------------------
export function HabitFormSheet({ habit, groups, defaultGroupId = '', onClose, onSaved }) {
  const editing = Boolean(habit)
  const [title, setTitle] = useState(habit?.title ?? '')
  const [emoji, setEmoji] = useState(habit?.emoji ?? HABIT_EMOJIS[0])
  const [kind, setKind] = useState(habit?.kind ?? 'check')
  const [target, setTarget] = useState(habit ? String(habit.target) : '')
  const [unit, setUnit] = useState(habit?.unit ?? '')
  const [goal, setGoal] = useState(habit?.goal ?? 'at_least')
  const [groupId, setGroupId] = useState(habit?.group_id ?? defaultGroupId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    const trimmed = title.trim()
    const targetNumber = Number(target)
    if (!trimmed) return setError('Give the habit a name.')
    if (kind === 'number' && !(targetNumber > 0)) return setError('Enter a daily target above zero.')
    setSaving(true)
    setError('')
    try {
      if (editing) await updateHabit(habit.id, { title: trimmed, emoji, ...(kind === 'number' ? { target: targetNumber, goal, unit } : {}) })
      else await createHabit({ title: trimmed, emoji, kind, target: targetNumber, goal, unit, groupId })
      onSaved(editing ? 'Habit updated' : 'Habit added')
    } catch (e) {
      setError(e.message || 'Could not save the habit')
      setSaving(false)
    }
  }

  return (
    <Sheet title={editing ? 'Edit habit' : 'New habit'} labelId="habit-form-title" onClose={onClose}>
      <form className="hb-form" onSubmit={submit}>
        <label className="field">
          <span>Name</span>
          <input value={title} maxLength={80} placeholder="e.g. Morning walk" autoFocus={!editing} onChange={(event) => setTitle(event.target.value)} />
        </label>

        <div className="field">
          <span>Icon</span>
          <div className="chips hb-emojis" role="radiogroup" aria-label="Icon">
            {HABIT_EMOJIS.map((item) => (
              <button type="button" key={item} role="radio" aria-checked={emoji === item} className={`chip hb-emoji${emoji === item ? ' on' : ''}`} onClick={() => setEmoji(item)}>{item}</button>
            ))}
          </div>
        </div>

        {!editing && (
          <div className="field">
            <span>How do you track it?</span>
            <div className="chips">
              <button type="button" className={`chip${kind === 'check' ? ' on' : ''}`} onClick={() => setKind('check')}>Yes / no each day</button>
              <button type="button" className={`chip${kind === 'number' ? ' on' : ''}`} onClick={() => setKind('number')}>Measure a number</button>
            </div>
          </div>
        )}

        {kind === 'number' && (
          <div className="field">
            <span>Goal is met when the day's total is</span>
            <div className="chips">
              <button type="button" aria-pressed={goal === 'at_least'} className={`chip${goal === 'at_least' ? ' on' : ''}`} onClick={() => setGoal('at_least')}>≥ At least</button>
              <button type="button" aria-pressed={goal === 'at_most'} className={`chip${goal === 'at_most' ? ' on' : ''}`} onClick={() => setGoal('at_most')}>≤ At most</button>
            </div>
          </div>
        )}

        {kind === 'number' && (
          <div className="hb-row">
            <label className="field">
              <span>{goal === 'at_most' ? 'Daily limit' : 'Daily target'}</span>
              <input inputMode="decimal" value={target} placeholder="8000" onChange={(event) => setTarget(event.target.value.replace(/[^0-9.]/g, ''))} />
            </label>
            <label className="field">
              <span>Unit</span>
              <input value={unit} maxLength={20} placeholder="steps, litres, pages" onChange={(event) => setUnit(event.target.value)} />
            </label>
          </div>
        )}
        {kind === 'number' && editing && <p className="muted hb-note">Changing the target applies to all days, so past days may flip between done and not done.</p>}

        {!editing && (
          <div className="field">
            <span>Who is it for?</span>
            <div className="chips">
              <button type="button" className={`chip${!groupId ? ' on' : ''}`} onClick={() => setGroupId('')}>🙋 Just me</button>
              {groups.map((group) => (
                <button type="button" key={group.id} className={`chip${groupId === group.id ? ' on' : ''}`} onClick={() => setGroupId(group.id)}>
                  {GROUP_KINDS[group.kind].emoji} {group.name}
                </button>
              ))}
            </div>
            {groupId && <p className="muted hb-note">Everyone in this group will track this habit and compete on it.</p>}
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="mini hb-primary hb-save-button" disabled={saving}>
          <span className="hb-save-mark" aria-hidden="true">{saving ? '◌' : '✓'}</span>
          {saving ? 'Saving…' : editing ? 'Save changes' : 'Save habit'}
        </button>
      </form>
    </Sheet>
  )
}

// One person's row in a leaderboard -------------------------------------------------------------------
export function LeaderRow({ row, name, isMe, habit, logs = [], days, weekMax = 7 }) {
  const badges = badgesFor(row)
  const logByDate = new Map(logs.map((log) => [log.log_date, log.value]))
  return (
    <li className={`hb-leader${isMe ? ' me' : ''}`}>
      <span className={`hb-rank r${Math.min(row.rank, 4)}`}>{row.rank}</span>
      <span className="avatar hb-avatar" aria-hidden="true">{initials(name)}</span>
      <div className="hb-leader-main">
        <strong>{isMe ? 'You' : name}</strong>
        <small>
          🔥 {row.current_streak} · {row.points} pts{successRate(row) === null ? '' : ` · ${successRate(row)}% achieved`} · {row.done_7}/{weekMax} this week
          {habit?.kind === 'number' && ` · ${Number(row.total_value).toLocaleString('en-IN')}${habit.unit ? ` ${habit.unit}` : ''} total`}
        </small>
        {days && (
          <span className="hb-dots" aria-hidden="true">
            {days.map((date) => {
              const value = logByDate.get(date)
              const state = value === undefined ? '' : isDone(habit, value) ? ' done' : ' part'
              return <i key={date} className={`hb-dot${state}`} title={date} />
            })}
          </span>
        )}
      </div>
      {badges.length > 0 && <span className="hb-badges" title={badges.map((badge) => badge.label).join(', ')}>{badges.slice(-3).map((badge) => badge.emoji).join('')}</span>}
    </li>
  )
}

// Habit detail: log a day, see the leaderboard ------------------------------------------------------------
export function HabitDetailSheet({ habit, group, rows, names, userId, onClose, onChanged, onEdit, onDeleted }) {
  const today = todayISO()
  const days = useMemo(() => lastDays(14, today), [today])
  const loggable = useMemo(() => lastDays(EDITABLE_DAYS + 1, today).reverse(), [today])
  const [logs, setLogs] = useState([])
  const [date, setDate] = useState(today)
  const [history, setHistory] = useState(null) // my own logs, for the progress stats
  const [sort, setSort] = useState('streak')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isOwner = habit.owner_id === userId

  async function loadLogs() {
    try {
      // Mine are fetched separately so a big group cannot crowd my older days out of the result.
      const [recent, own] = await Promise.all([
        getHabitLogs({ since: days[0], habitId: habit.id }),
        getHabitLogs({ since: addDays(today, 1 - HISTORY_DAYS), habitId: habit.id, memberId: userId }),
      ])
      setLogs(recent)
      setHistory(own)
    } catch (e) { setError(e.message || 'Could not load history') }
  }
  useEffect(() => { loadLogs() }, [habit.id])

  const mine = logs.find((log) => log.member_id === userId && log.log_date === date)
  useEffect(() => { setDraft(mine ? formatValue(mine.value) : '') }, [date, mine?.value])

  async function save(value) {
    setBusy(true)
    setError('')
    try {
      if (value !== null) await saveHabitLog(habit.id, userId, date, value)
      else await clearHabitLog(habit.id, userId, date)
      await Promise.all([loadLogs(), onChanged()])
    } catch (e) {
      setError(e.message || 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${habit.title}"${group ? ' for everyone in the group' : ''}? All history is lost.`)) return
    try {
      await deleteHabit(habit.id)
      onDeleted()
    } catch (e) {
      setError(e.message || 'Could not delete')
    }
  }

  const ranked = rankRows(rows, sort)
  const logsByMember = (memberId) => logs.filter((log) => log.member_id === memberId)

  return (
    <Sheet title={`${habit.emoji || '🎯'} ${habit.title}`} labelId="habit-detail-title" onClose={onClose}>
      <p className="muted hb-sub">
        {habit.kind === 'number' ? `Goal: ${habit.goal === 'at_most' ? '≤' : '≥'} ${Number(habit.target).toLocaleString('en-IN')}${habit.unit ? ` ${habit.unit}` : ''} a day` : 'Goal: check in every day'}
        {group ? ` · ${GROUP_KINDS[group.kind].emoji} ${group.name}` : ''}
      </p>

      <section className="hb-log card" aria-label="Log a day">
        <div className="chips hb-days" role="radiogroup" aria-label="Day to log">
          {loggable.map((item) => (
            <button type="button" key={item} role="radio" aria-checked={date === item} className={`chip${date === item ? ' on' : ''}`} onClick={() => setDate(item)}>{dayLabel(item, today)}</button>
          ))}
        </div>
        {habit.kind === 'check' ? (
          mine ? (
            <button type="button" className="mini hb-primary hb-undo" disabled={busy} onClick={() => save(null)}>
              {mine.value > 0 ? 'Undo check-in' : 'Undo missed'}
            </button>
          ) : (
            <div className="hb-row">
              <button type="button" className="mini hb-primary" disabled={busy} onClick={() => save(1)}>Mark {dayLabel(date, today).toLowerCase()} as done</button>
              <button type="button" className="mini ghost hb-danger" disabled={busy} onClick={() => save(0)}>Missed</button>
            </div>
          )
        ) : (
          <form className="hb-row" onSubmit={(event) => { event.preventDefault(); const value = Number(draft); if (draft !== '' && value >= 0) save(value || null) }}>
            <label className="field">
              <span>{habit.unit || 'Amount'} · {dayLabel(date, today)}</span>
              <input inputMode="decimal" value={draft} placeholder={formatValue(habit.target)} onChange={(event) => setDraft(event.target.value.replace(/[^0-9.]/g, ''))} />
            </label>
            <button type="submit" className="mini hb-primary" disabled={busy || draft === ''}>Save</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {history && <HabitStats habit={habit} stat={rows.find((row) => row.member_id === userId)} logs={history} today={today} />}

      <section aria-label="Leaderboard">
        <div className="hb-board-head">
          <h3>{group ? 'Leaderboard' : 'Your progress'}</h3>
          {rows.length > 1 && (
            <div className="chips hb-sorts" role="radiogroup" aria-label="Sort by">
              {SORTS.map((item) => (
                <button type="button" key={item.id} role="radio" aria-checked={sort === item.id} className={`chip pick${sort === item.id ? ' on' : ''}`} onClick={() => setSort(item.id)}>{item.label}</button>
              ))}
            </div>
          )}
        </div>
        <ul className="hb-leaders">
          {ranked.map((row) => (
            <LeaderRow key={row.member_id} row={row} name={names.get(row.member_id) || 'Someone'} isMe={row.member_id === userId} habit={habit} logs={logsByMember(row.member_id)} days={days} />
          ))}
        </ul>
        <p className="muted hb-note hb-legend">Dots show the last 14 days: green = target met, red = logged but goal missed, grey = no entry. Streak counts days with an entry, and a missed day ends it. Points: 10 per day the target is met, +5 on each such day from the 7th in a row.</p>
      </section>

      {isOwner && (
        <div className="hb-row hb-actions">
          <button type="button" className="mini ghost" onClick={onEdit}>Edit</button>
          <button type="button" className="mini ghost hb-danger" onClick={remove}>Delete</button>
        </div>
      )}
    </Sheet>
  )
}

// Groups: create, then manage ---------------------------------------------------------------------------------
export function GroupSheet({ group, names, userId, onClose, onChanged, onShareLink }) {
  const creating = !group
  const isOwner = group?.created_by === userId
  const [name, setName] = useState(group?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const memberIds = group?.member_ids ?? []

  // The sheet closes only if the action worked; on failure it stays open with the error.
  async function run(action, done, { close = false } = {}) {
    setBusy(true)
    setError('')
    try {
      await action()
      if (close) onClose() // before reloading, so a removed group never renders as "New group"
      await onChanged(done)
    } catch (e) {
      setError(e.message || 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function create(event) {
    event.preventDefault()
    if (!name.trim()) return setError('Give the group a name.')
    await run(() => createHabitGroup(name), 'Group created', { close: true })
  }

  return (
    <Sheet title={creating ? 'New group' : group.name} labelId="habit-group-title" onClose={onClose} titleActions={!creating && isOwner && (
      <div className="hb-group-actions">
        <button type="button" className="hb-group-action" aria-label="Create invite link" title="Create invite link" onClick={onShareLink}>↗</button>
        <button type="button" className="hb-group-action" aria-label="Rename group" title="Rename group" onClick={() => setRenaming((value) => !value)}>✎</button>
      </div>
    )}>
      {creating ? (
        <form className="hb-form" onSubmit={create}>
          <label className="field">
            <span>Group name</span>
            <input value={name} maxLength={60} placeholder="e.g. Us, Gym gang" autoFocus onChange={(event) => setName(event.target.value)} />
          </label>
          <p className="muted hb-note">Groups can have up to 20 people, including groups of two. Share the group link to invite people.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="mini hb-primary" disabled={busy}>Create group</button>
        </form>
      ) : (
        <>
          <p className="muted hb-sub">{GROUP_KINDS[group.kind].emoji} Group · {memberIds.length} {memberIds.length === 1 ? 'person' : 'people'}</p>
          {error && <p className="error" role="alert">{error}</p>}

          <section aria-label="Members">
            <h3 className="hb-h3">Members</h3>
            <ul className="hb-list">
              {memberIds.map((id) => (
                <li className="hb-item" key={id}>
                  <span className="avatar hb-avatar" aria-hidden="true">{initials(names.get(id))}</span>
                  <div className="hb-item-main">
                    <strong>{id === userId ? 'You' : names.get(id) || 'Someone'}</strong>
                    {id === group.created_by && <small>Owner</small>}
                  </div>
                  {isOwner && id !== userId && (
                    <button type="button" className="mini ghost" disabled={busy} onClick={() => window.confirm(`Remove ${names.get(id) || 'this person'} from the group?`) && run(() => removeHabitGroupMember(group.id, id), 'Removed')}>Remove</button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {isOwner && renaming && (
            <form className="hb-row" onSubmit={(event) => { event.preventDefault(); if (name.trim() && name.trim() !== group.name) run(() => renameHabitGroup(group.id, name), 'Renamed') }}>
              <label className="field">
                <span>Rename</span>
                <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
              </label>
              <button type="submit" className="mini ghost" disabled={busy || !name.trim() || name.trim() === group.name}>Save</button>
            </form>
          )}

          <div className="hb-row hb-actions">
            {isOwner ? (
              <button type="button" className="mini ghost hb-danger" disabled={busy} onClick={async () => {
                if (!window.confirm(`Delete "${group.name}"? Its habits and history are deleted for everyone.`)) return
                await run(() => deleteHabitGroup(group.id), 'Group deleted', { close: true })
              }}>Delete group</button>
            ) : (
              <button type="button" className="mini ghost hb-danger" disabled={busy} onClick={async () => {
                if (!window.confirm(`Leave "${group.name}"?`)) return
                await run(() => removeHabitGroupMember(group.id, userId), 'You left the group', { close: true })
              }}>Leave group</button>
            )}
          </div>
        </>
      )}
    </Sheet>
  )
}

export function GroupInviteSheet({ group, onClose }) {
  const [invites, setInvites] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    if (!group) return
    setLoading(true)
    setError('')
    try {
      setInvites(await getHabitGroupInvites(group.id))
    } catch (e) {
      setError(e.message || 'Could not load group links')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [group?.id])

  async function create() {
    setBusy(true)
    setError('')
    try {
      await createHabitGroupInvite(group.id)
      setNotice('Link created. It expires in 24 hours and can be used by multiple people.')
      await load()
    } catch (e) {
      setError(e.message || 'Could not create group link')
    } finally {
      setBusy(false)
    }
  }

  async function revoke(token) {
    if (!window.confirm('Revoke this link? People who have already joined will remain in the group.')) return
    setBusy(true)
    setError('')
    try {
      await revokeHabitGroupInvite(token)
      setNotice('Link revoked')
      await load()
    } catch (e) {
      setError(e.message || 'Could not revoke group link')
    } finally {
      setBusy(false)
    }
  }

  async function copy(token) {
    const url = new URL('./index.html', window.location.href)
    url.searchParams.set('habit_group_invite', token)
    try {
      await navigator.clipboard.writeText(url.href)
      setNotice('Link copied')
    } catch (e) {
      setError(e.message || 'Could not copy link. Select and copy it manually.')
    }
  }

  return (
    <Sheet title={`Share ${group?.name || 'group'}`} labelId="group-invite-title" onClose={onClose}>
      <p className="muted hb-sub">The link can be used by anyone for 24 hours. Joining grants access only to this group’s habits.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="invite-message" role="status">{notice}</p>}
      <button type="button" className="mini hb-primary" disabled={busy || !group} onClick={create}>
        {busy ? 'Please wait…' : 'Create share link'}
      </button>
      {loading ? <p className="muted">Loading active links…</p> : invites.length === 0 ? (
        <p className="muted hb-note">No active links. Create one to invite people directly into this group.</p>
      ) : (
        <ul className="hb-list">
          {invites.map((invite) => {
            const url = new URL('./index.html', window.location.href)
            url.searchParams.set('habit_group_invite', invite.token)
            return (
              <li className="hb-item hb-invite" key={invite.token}>
                <div className="hb-item-main">
                  <strong>{invite.accepted_count} {invite.accepted_count === 1 ? 'person has' : 'people have'} joined</strong>
                  <small>Expires {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(invite.expires_at))}</small>
                  <input aria-label="Group invite link" value={url.href} readOnly onFocus={(event) => event.target.select()} />
                </div>
                <button type="button" className="mini" disabled={busy} onClick={() => copy(invite.token)}>Copy</button>
                <button type="button" className="mini ghost" disabled={busy} onClick={() => revoke(invite.token)}>Revoke</button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}
