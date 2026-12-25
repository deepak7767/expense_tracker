import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getActivity } from './activityDb.js'
import './Notifications.css'

const FILTERS = [['all', 'All'], ['expenses', 'Expenses'], ['tasks', 'Tasks'], ['habits', 'Habits']]
const ICONS = {
  expenses: <><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12.5h2M3 10h18" /></>,
  tasks: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  habits: <path d="M12 3s6 4.8 6 10.500a6 6 0 0 1-12 0c0-2.3 1.2-4 1.200-4s1.200 1.7 2.600 2C9.400 8 12 3 12 3Z" />,
}

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
function dayLabel(at) {
  const days = Math.round((startOfDay(new Date()) - startOfDay(new Date(at))) / 86400000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return 'Earlier'
}
function when(at) {
  const minutes = Math.floor((Date.now() - new Date(at).getTime()) / 60000)
  const label = dayLabel(at)
  if (label === 'Today') {
    if (minutes < 1) return 'Just now'
    return minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`
  }
  const options = label === 'Yesterday' ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' }
  return new Intl.DateTimeFormat('en-IN', options).format(new Date(at))
}

export default function Notifications({ userId, onOpenModule }) {
  const storageKey = `activity-seen-${userId}`
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [seen, setSeen] = useState(() => {
    try { return Number(localStorage.getItem(storageKey)) || 0 } catch { return 0 }
  })
  // What was unread when the panel was opened, so it stays highlighted while reading.
  const [openedSeen, setOpenedSeen] = useState(seen)

  const load = useCallback(async () => {
    try {
      setItems(await getActivity())
      setError('')
    } catch (e) {
      setError(e.message || 'Could not load activity')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(onVisible, 60000)
    return () => { document.removeEventListener('visibilitychange', onVisible); window.clearInterval(timer) }
  }, [load])

  const isNew = (item, after) => item.actor !== userId && new Date(item.at).getTime() > after
  const unread = items.filter((item) => isNew(item, seen)).length
  const shown = items.filter((item) => filter === 'all' || item.module === filter)
  const groups = ['Today', 'Yesterday', 'Earlier']
    .map((label) => ({ label, rows: shown.filter((item) => dayLabel(item.at) === label) }))
    .filter((group) => group.rows.length)
  const newCount = (id) => items.filter((item) => (id === 'all' || item.module === id) && isNew(item, openedSeen)).length

  // Mark as seen on close, so rows that arrive while the panel is open are counted too.
  function close() {
    const newest = items.length ? new Date(items[0].at).getTime() : seen
    setSeen(newest)
    try { localStorage.setItem(storageKey, String(newest)) } catch { /* private mode */ }
    setOpen(false)
  }

  return (
    <>
      <button type="button" className="settings-nav-btn notif-btn" aria-label={`Notifications, ${unread} new`}
        onClick={() => { setOpenedSeen(seen); setOpen(true); load() }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && <span className="notif-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && createPortal(
        <section className="notif-page" role="dialog" aria-modal="true" aria-labelledby="notif-title">
          <div className="notif-inner">
            <header className="notif-head">
              <div className="notif-title">
                <button type="button" className="notif-back" onClick={close} aria-label="Back">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
                </button>
                <h2 id="notif-title">Notifications</h2>
              </div>
              <div className="notif-tabs" role="group" aria-label="Filter by module">
                {FILTERS.map(([id, label]) => (
                  <button type="button" key={id} className={`notif-tab${filter === id ? ' on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                    {label}
                    {newCount(id) > 0 && <span className="notif-count">{newCount(id)}</span>}
                  </button>
                ))}
              </div>
            </header>
            {error && <p className="error" role="alert">{error}</p>}
            {loading && <p className="notif-empty">Loading…</p>}
            {!loading && !error && !groups.length && <p className="notif-empty">Nothing here in the last 30 days.</p>}
            {groups.map((group) => (
              <div key={group.label}>
                <h3 className="notif-day">{group.label}</h3>
                <ul className="notif-list">
                  {group.rows.map((item) => {
                    const unreadRow = isNew(item, openedSeen)
                    const who = item.actor ? (item.actor === userId ? 'You' : item.name) : ''
                    return (
                      <li key={item.key}>
                        <button type="button" className={`notif-row ${item.module}${unreadRow ? ' unread' : ''}`}
                          onClick={() => { close(); onOpenModule(item.module === 'tasks' ? 'reminders' : item.module) }}>
                          <span className="notif-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[item.module]}</svg>
                          </span>
                          <span className="notif-text">
                            <span>{who && <strong>{who} </strong>}{item.text}{item.forId && <> for <strong>{item.forId === userId ? 'you' : item.forName}</strong></>}</span>
                            <small>{when(item.at)}</small>
                          </span>
                          {unreadRow && <span className="notif-dot" role="img" aria-label="New" />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>,
        document.body,
      )}
    </>
  )
}
