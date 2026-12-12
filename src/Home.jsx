import { useCallback, useEffect, useState } from 'react'
import AddExpenseSheet from '../components/AddExpenseSheet.jsx'
import { getLookups, getRecentExpenses } from '../lib/db.js'

const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n)

export default function Home({ user, onSignOut }) {
  const [open, setOpen] = useState(false)
  const [lookups, setLookups] = useState({ categories: [], banks: [], members: [] })
  const [recent, setRecent] = useState([])
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setError('')
      const [l, r] = await Promise.all([getLookups(), getRecentExpenses()])
      setLookups(l); setRecent(r)
    } catch (e) { setError(e.message || 'Could not load data') }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const name = (list, id) => list.find((x) => x.id === id)?.name ?? '—'

  return (
    <div className="app">
      <header className="topbar">
        <h1>Expenses</h1>
        <button className="signout" onClick={onSignOut}>Sign out</button>
      </header>

      <main className="content">
        <button className="add-btn" onClick={() => setOpen(true)}>
          <span className="plus">+</span> Add expense
        </button>

        {error && <p className="error">{error}</p>}

        <section className="card">
          <h2>Recent</h2>
          {recent.length === 0 ? (
            <p className="muted">No expenses yet. Tap “Add expense” to log your first one.</p>
          ) : (
            <ul className="list">
              {recent.map((e) => (
                <li key={e.id}>
                  <div>
                    <strong>{name(lookups.categories, e.category_id)}</strong>
                    <small>{e.spent_on} · {name(lookups.banks, e.bank_id)} · {name(lookups.members, e.paid_by)}</small>
                  </div>
                  <span className="amt">{fmt(e.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Dashboard visualizations will go here */}
      </main>

      {open && (
        <AddExpenseSheet
          lookups={lookups}
          currentUserId={user.id}
          onLookupAdded={refresh}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); setToast('Expense added'); refresh(); setTimeout(() => setToast(''), 2200) }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
