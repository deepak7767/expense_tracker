import { useCallback, useEffect, useState } from 'react'
import AddExpenseSheet from './AddExpenseSheet.jsx'
import GoalsSheet from './GoalsSheet.jsx'
import { createMemberInvite, deleteExpense, getExpenses, getLookups, getRecentExpenses } from './db.js'

const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n)

export default function Home({ user, inviteNotice, onSignOut }) {
  const [open, setOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [goalsOpen, setGoalsOpen] = useState(false)
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [inviteMessage, setInviteMessage] = useState('')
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

  async function showHistory() {
    setHistoryOpen(true)
    setHistoryLoading(true)
    setHistoryError('')
    try {
      setHistory(await getExpenses())
    } catch (e) {
      setHistoryError(e.message || 'Could not load transaction history')
    } finally {
      setHistoryLoading(false)
    }
  }

  async function removeExpense(expense) {
    if (!window.confirm('Delete this expense? This action cannot be undone.')) return
    setDeletingId(expense.id)
    setHistoryError('')
    try {
      await deleteExpense(expense.id)
      setHistory((items) => items.filter((item) => item.id !== expense.id))
      await refresh()
      setToast('Expense deleted')
      setTimeout(() => setToast(''), 2200)
    } catch (e) {
      setHistoryError(e.message || 'Could not delete expense')
    } finally {
      setDeletingId('')
    }
  }

  async function showInvite() {
    setInviteOpen(true)
    setInviteLoading(true)
    setInviteLink('')
    setInviteMessage('')
    try {
      const token = await createMemberInvite(user.id)
      const inviteUrl = new URL('./index.html', window.location.href)
      inviteUrl.searchParams.set('invite', token)
      setInviteLink(inviteUrl.href)
    } catch (e) {
      setInviteMessage(e.message || 'Could not create invite')
    } finally {
      setInviteLoading(false)
    }
  }

  async function shareInvite() {
    try {
      await navigator.share({
        title: 'Join my shared expenses',
        text: 'Create an account to track shared expenses with me.',
        url: inviteLink,
      })
    } catch (e) {
      if (e.name !== 'AbortError') setInviteMessage(e.message || 'Could not open sharing')
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setInviteMessage('Invite link copied')
    } catch (e) {
      setInviteMessage(e.message || 'Could not copy invite link')
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Expenses</h1>
        <div className="top-actions">
          <button className="invite-btn" onClick={showInvite}>Invite member</button>
          <button className="signout" onClick={onSignOut}>Sign out</button>
        </div>
      </header>

      <main className="content">
        <div className="bottom-actions">
          <button className="history-btn" onClick={() => setGoalsOpen(true)}>Goals</button>
          <button className="add-btn" aria-label="Add expense" title="Add expense" onClick={() => setOpen(true)}>
            <span className="plus" aria-hidden="true">+</span>
          </button>
          <button className="history-btn" onClick={showHistory}>History</button>
        </div>

        {inviteNotice && <p className={inviteNotice.startsWith('Invite accepted') ? 'invite-message' : 'error'} role="status">{inviteNotice}</p>}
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

      {(open || editingExpense) && (
        <AddExpenseSheet
          key={editingExpense?.id ?? 'new'}
          expense={editingExpense}
          lookups={lookups}
          currentUserId={user.id}
          onLookupAdded={refresh}
          onRefreshLookups={refresh}
          onClose={() => { setOpen(false); setEditingExpense(null) }}
          onSaved={() => {
            const wasEditing = Boolean(editingExpense)
            setOpen(false); setEditingExpense(null)
            setToast(wasEditing ? 'Expense updated' : 'Expense added')
            refresh()
            setTimeout(() => setToast(''), 2200)
            if (historyOpen) showHistory()
          }}
        />
      )}
      {goalsOpen && <GoalsSheet user={user} lookups={lookups} onClose={() => setGoalsOpen(false)} />}
      {historyOpen && (
        <div className="backdrop" onClick={() => setHistoryOpen(false)}>
          <section className="history-dialog" role="dialog" aria-modal="true" aria-labelledby="history-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2 id="history-title">Transaction history</h2>
              <button type="button" className="x" onClick={() => setHistoryOpen(false)} aria-label="Close">×</button>
            </div>
            {historyError && <p className="error">{historyError}</p>}
            {historyLoading ? <p className="muted">Loading transactions…</p> : history.length === 0 ? (
              <p className="muted">No transactions yet.</p>
            ) : (
              <ul className="history-list">
                {history.map((e) => (
                  <li key={e.id} className="history-item">
                    <div className="history-details">
                      <strong>{name(lookups.categories, e.category_id)} · {fmt(e.amount)}</strong>
                      <small>{e.spent_on} · {name(lookups.banks, e.bank_id)} · Paid by {name(lookups.members, e.paid_by)}</small>
                      {e.note && <small>{e.note}</small>}
                      {e.created_by === user.id ? (
                        <div className="history-actions">
                          <button type="button" className="mini ghost" onClick={() => setEditingExpense(e)}>Edit</button>
                          <button type="button" className="mini danger-btn" disabled={deletingId === e.id} onClick={() => removeExpense(e)}>
                            {deletingId === e.id ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      ) : <small className="muted">Added by another member</small>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      {inviteOpen && (
        <div className="backdrop" onClick={() => setInviteOpen(false)}>
          <section className="invite-dialog" role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2 id="invite-title">Invite a member</h2>
              <button type="button" className="x" onClick={() => setInviteOpen(false)} aria-label="Close">×</button>
            </div>
            <p className="muted">Share this link with one person. Once they accept it, you’ll both see each other’s expenses and can add expenses for one another.</p>
            <input aria-label="Signup invite link" value={inviteLoading ? 'Creating invite…' : inviteLink} readOnly onFocus={(e) => e.target.select()} />
            <div className="invite-actions">
              {typeof navigator.share === 'function' && <button type="button" className="mini" disabled={!inviteLink} onClick={shareInvite}>Share invite</button>}
              <button type="button" className="mini ghost" disabled={!inviteLink} onClick={copyInvite}>Copy link</button>
            </div>
            <p className="invite-warning">The first signed-in person to accept this link will be connected to your expenses. They won’t see anyone else’s expenses. Sign-ups must be enabled for new members.</p>
            {inviteMessage && <p className="invite-message" role="status">{inviteMessage}</p>}
          </section>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
