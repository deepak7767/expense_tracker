import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getActivity } from './activityDb.js'
import './Notifications.css'

const FILTERS = [['all', 'All'], ['expenses', 'Expenses'], ['tasks', 'Tasks'], ['habits', 'Habits']]
const ICONS = { expenses: '₹', tasks: '✓', habits: '🔥' }

const when = (at) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(at))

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
        <div className="backdrop" onClick={close}>
          <section className="sheet notif-sheet" role="dialog" aria-modal="true" aria-labelledby="notif-title" onClick={(event) => event.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="notif-title">Activity</h2>
              <button type="button" className="x" onClick={close} aria-label="Close">×</button>
            </div>
            <div className="chips" role="group" aria-label="Filter by module">
              {FILTERS.map(([id, label]) => (
                <button type="button" key={id} className={`chip${filter === id ? ' on' : ''}`} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
              ))}
            </div>
            {error && <p className="error" role="alert">{error}</p>}
            {loading && <p className="muted">Loading…</p>}
            {!loading && !error && !shown.length && <p className="muted">No activity in the last 30 days.</p>}
            <ul className="notif-list">
              {shown.map((item) => (
                <li key={item.key}>
                  <button type="button" className={`notif-row${isNew(item, openedSeen) ? ' unread' : ''}`}
                    onClick={() => { close(); onOpenModule(item.module === 'tasks' ? 'reminders' : item.module) }}>
                    <span className="notif-icon" aria-hidden="true">{ICONS[item.module]}</span>
                    <span>
                      <span>{item.actor && <strong>{item.actor === userId ? 'You' : item.name} </strong>}{item.text}</span>
                      <small>{when(item.at)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>,
        document.body,
      )}
    </>
  )
}
