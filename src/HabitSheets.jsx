import { useEffect, useMemo, useState } from 'react'
import {
  addHabitGroupMember, clearHabitLog, createHabit, createHabitGroup, createHabitInvite, deleteHabit, deleteHabitGroup,
  getHabitInvites, getHabitLogs, removeHabitGroupMember, renameHabitGroup, revokeHabitInvite, saveHabitLog, updateHabit,
} from './habitsDb.js'
import {
  GROUP_KINDS, HABIT_EMOJIS, SORTS, badgesFor, dayLabel, formatValue, initials, isDone, lastDays, rankRows, todayISO,
} from './habitUtils.js'

function useSheetScrollLock() {
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])
}

function Sheet({ title, labelId, onClose, children }) {
  useSheetScrollLock()
  return (
    <div className="backdrop" onClick={onClose}>
      <section className="sheet hb-sheet" role="dialog" aria-modal="true" aria-labelledby={labelId} onClick={(event) => event.stopPropagation()}>
        <div className="grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id={labelId}>{title}</h2>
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
      if (editing) await updateHabit(habit.id, { title: trimmed, emoji, ...(kind === 'number' ? { target: targetNumber, unit } : {}) })
      else await createHabit({ title: trimmed, emoji, kind, target: targetNumber, unit, groupId })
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
          <div className="hb-row">
            <label className="field">
              <span>Daily target</span>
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
            <span>Who is doing it?</span>
            <div className="chips">
              <button type="button" className={`chip${groupId === '' ? ' on' : ''}`} onClick={() => setGroupId('')}>Just me</button>
              {groups.map((group) => (
                <button type="button" key={group.id} className={`chip${groupId === group.id ? ' on' : ''}`} onClick={() => setGroupId(group.id)}>
                  {GROUP_KINDS[group.kind].emoji} {group.name}
                </button>
              ))}
            </div>
            {groupId && <p className="muted hb-note">Everyone in this group will track this habit and compete on it.</p>}
            {groups.length === 0 && <p className="muted hb-note">Create a group in the Friends tab to track habits together.</p>}
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="mini hb-primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add habit'}</button>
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
          🔥 {row.current_streak} · {row.points} pts · {row.done_7}/{weekMax} this week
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
  const loggable = useMemo(() => lastDays(4, today).reverse(), [today])
  const [logs, setLogs] = useState([])
  const [date, setDate] = useState(today)
  const [sort, setSort] = useState('streak')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isOwner = habit.owner_id === userId

  async function loadLogs() {
    try { setLogs(await getHabitLogs({ since: days[0], habitId: habit.id })) } catch (e) { setError(e.message || 'Could not load history') }
  }
  useEffect(() => { loadLogs() }, [habit.id])

  const mine = logs.find((log) => log.member_id === userId && log.log_date === date)
  useEffect(() => { setDraft(mine ? formatValue(mine.value) : '') }, [date, mine?.value])

  async function save(value) {
    setBusy(true)
    setError('')
    try {
      if (value > 0) await saveHabitLog(habit.id, userId, date, value)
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
        {habit.kind === 'number' ? `Goal: ${Number(habit.target).toLocaleString('en-IN')}${habit.unit ? ` ${habit.unit}` : ''} a day` : 'Goal: check in every day'}
        {group ? ` · ${GROUP_KINDS[group.kind].emoji} ${group.name}` : ' · Personal'}
      </p>

      <section className="hb-log card" aria-label="Log a day">
        <div className="chips hb-days" role="radiogroup" aria-label="Day to log">
          {loggable.map((item) => (
            <button type="button" key={item} role="radio" aria-checked={date === item} className={`chip${date === item ? ' on' : ''}`} onClick={() => setDate(item)}>{dayLabel(item, today)}</button>
          ))}
        </div>
        {habit.kind === 'check' ? (
          <button type="button" className={`mini hb-primary${mine ? ' hb-undo' : ''}`} disabled={busy} onClick={() => save(mine ? 0 : 1)}>
            {mine ? 'Undo check-in' : `Mark ${dayLabel(date, today).toLowerCase()} as done`}
          </button>
        ) : (
          <form className="hb-row" onSubmit={(event) => { event.preventDefault(); const value = Number(draft); if (draft !== '' && value >= 0) save(value) }}>
            <label className="field">
              <span>{habit.unit || 'Amount'} on {dayLabel(date, today).toLowerCase()}</span>
              <input inputMode="decimal" value={draft} placeholder={formatValue(habit.target)} onChange={(event) => setDraft(event.target.value.replace(/[^0-9.]/g, ''))} />
            </label>
            <button type="submit" className="mini hb-primary" disabled={busy || draft === ''}>Save</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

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
        <p className="muted hb-note hb-legend">Dots show the last 14 days: filled = target met, half = logged but short. Points: 10 per day, +5 on each day from the 7th of an unbroken run.</p>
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

// Friends: invite links ------------------------------------------------------------------------------------
export function InviteSheet({ userId, onClose }) {
  const [invites, setInvites] = useState([])
  const [maxUses, setMaxUses] = useState('1')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const linkFor = (token) => {
    const url = new URL('./index.html', window.location.href)
    url.searchParams.set('habit_invite', token)
    return url.href
  }

  async function load() {
    setLoading(true)
    try { setInvites(await getHabitInvites(userId)) } catch (e) { setMessage(e.message || 'Could not load invites') } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  async function create() {
    setMessage('')
    try {
      await createHabitInvite(userId, maxUses === 'unlimited' ? null : Number(maxUses))
      await load()
    } catch (e) {
      setMessage(e.message || 'Could not create invite')
    }
  }

  async function share(token) {
    const link = linkFor(token)
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join me on Habits', text: 'Be my habit buddy — create an account and join with this link.', url: link })
        return
      }
      await navigator.clipboard.writeText(link)
      setMessage('Link copied')
    } catch (e) {
      if (e?.name !== 'AbortError') setMessage('Could not share. Copy the link manually.')
    }
  }

  async function revoke(token) {
    try { await revokeHabitInvite(token); await load() } catch (e) { setMessage(e.message || 'Could not revoke invite') }
  }

  return (
    <Sheet title="Invite a friend" labelId="habit-invite-title" onClose={onClose}>
      <p className="muted hb-sub">Friends you add here only see your habits and the groups you share. Your expenses and tasks stay private.</p>
      {message && <p className="invite-message" role="status">{message}</p>}
      <div className="hb-row">
        <label className="field">
          <span>People who can use the link</span>
          <select value={maxUses} onChange={(event) => setMaxUses(event.target.value)}>
            <option value="1">1 person</option>
            <option value="3">3 people</option>
            <option value="5">5 people</option>
            <option value="10">10 people</option>
            <option value="unlimited">Anyone, for 7 days</option>
          </select>
        </label>
        <button type="button" className="mini hb-primary" onClick={create}>New link</button>
      </div>
      {loading ? <p className="muted">Loading…</p> : invites.length === 0 ? <p className="muted">No active links yet.</p> : (
        <ul className="hb-list">
          {invites.map((invite) => (
            <li className="hb-item" key={invite.token}>
              <div className="hb-item-main">
                <strong>{invite.max_uses === null ? 'Open link' : `${invite.accepted_count}/${invite.max_uses} used`}</strong>
                <small>Expires {new Date(invite.expires_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small>
              </div>
              <button type="button" className="mini" onClick={() => share(invite.token)}>Share</button>
              <button type="button" className="mini ghost" onClick={() => revoke(invite.token)}>Revoke</button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}

// Groups: create, then manage ---------------------------------------------------------------------------------
export function GroupSheet({ group, friends, names, userId, onClose, onChanged }) {
  const creating = !group
  const isOwner = group?.created_by === userId
  const [name, setName] = useState(group?.name ?? '')
  const [kind, setKind] = useState(group?.kind ?? 'couple')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const memberIds = group?.member_ids ?? []
  const addable = friends.filter((friend) => !memberIds.includes(friend.id))
  const full = group?.kind === 'couple' && memberIds.length >= 2

  async function run(action, done) {
    setBusy(true)
    setError('')
    try {
      await action()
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
    await run(async () => { await createHabitGroup(name, kind) }, 'Group created')
    onClose()
  }

  return (
    <Sheet title={creating ? 'New group' : group.name} labelId="habit-group-title" onClose={onClose}>
      {creating ? (
        <form className="hb-form" onSubmit={create}>
          <label className="field">
            <span>Group name</span>
            <input value={name} maxLength={60} placeholder="e.g. Us, Gym gang" autoFocus onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="field">
            <span>Type</span>
            <div className="chips">
              {Object.entries(GROUP_KINDS).map(([id, item]) => (
                <button type="button" key={id} className={`chip${kind === id ? ' on' : ''}`} onClick={() => setKind(id)}>{item.emoji} {item.label}</button>
              ))}
            </div>
            <p className="muted hb-note">{GROUP_KINDS[kind].hint}. You can add people from your friends list after creating it.</p>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="mini hb-primary" disabled={busy}>Create group</button>
        </form>
      ) : (
        <>
          <p className="muted hb-sub">{GROUP_KINDS[group.kind].emoji} {GROUP_KINDS[group.kind].label} group · {memberIds.length} {memberIds.length === 1 ? 'person' : 'people'}</p>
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

          {isOwner && (
            <section aria-label="Add people">
              <h3 className="hb-h3">Add a friend</h3>
              {full ? <p className="muted hb-note">A couple group holds two people.</p>
                : addable.length === 0 ? <p className="muted hb-note">Everyone in your friends list is already here. Invite more people from the Friends tab.</p>
                : (
                  <div className="chips">
                    {addable.map((friend) => (
                      <button type="button" key={friend.id} className="chip pick" disabled={busy} onClick={() => run(() => addHabitGroupMember(group.id, friend.id), `${friend.name} added`)}>
                        <span className="avatar" aria-hidden="true">{initials(friend.name)}</span>{friend.name}
                      </button>
                    ))}
                  </div>
                )}
            </section>
          )}

          {isOwner && (
            <form className="hb-row" onSubmit={(event) => { event.preventDefault(); if (name.trim() && name.trim() !== group.name) run(() => renameHabitGroup(group.id, name), 'Renamed') }}>
              <label className="field">
                <span>Rename</span>
                <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
              </label>
              <button type="submit" className="mini ghost" disabled={busy || !name.trim() || name.trim() === group.name}>Rename</button>
            </form>
          )}

          <div className="hb-row hb-actions">
            {isOwner ? (
              <button type="button" className="mini ghost hb-danger" disabled={busy} onClick={async () => {
                if (!window.confirm(`Delete "${group.name}"? Its habits and history are deleted for everyone.`)) return
                await run(() => deleteHabitGroup(group.id), 'Group deleted')
                onClose()
              }}>Delete group</button>
            ) : (
              <button type="button" className="mini ghost hb-danger" disabled={busy} onClick={async () => {
                if (!window.confirm(`Leave "${group.name}"?`)) return
                await run(() => removeHabitGroupMember(group.id, userId), 'You left the group')
                onClose()
              }}>Leave group</button>
            )}
          </div>
        </>
      )}
    </Sheet>
  )
}
