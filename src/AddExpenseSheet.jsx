import { useState } from 'react'
import { addExpense, addLookup, updateExpense } from './db.js'

const CATEGORY_COLORS = ['#0d9488', '#7c3aed', '#ea580c', '#2563eb', '#db2777', '#65a30d', '#0891b2', '#b45309']
const OTHER_COLOR = '#94a3b8'
const LAST_BANK_KEY = 'spendly:lastBank'

const isoDate = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const today = () => isoDate(new Date())
const yesterday = () => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return isoDate(d)
}
const shortDate = (value) => {
  const [y, m, d] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d))
}
const initials = (value) => (value || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
const readLastBank = () => { try { return localStorage.getItem(LAST_BANK_KEY) || '' } catch { return '' } }
const saveLastBank = (id) => { try { localStorage.setItem(LAST_BANK_KEY, id) } catch { /* ignore */ } }
const money = (value) => {
  const n = Number(value)
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n)
}

// Tap-to-select chips with an inline "+ New" option so categories/banks aren't duplicated.
function ChipSelect({ label, table, items, value, onChange, onAdded, colored }) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function commit() {
    if (!draft.trim()) return setAdding(false)
    setBusy(true); setError('')
    try {
      const row = await addLookup(table, draft)
      await onAdded()
      onChange(row.id)
      setAdding(false); setDraft('')
    } catch (e) {
      setError(e.message || `Could not add ${label.toLowerCase()}`)
    } finally { setBusy(false) }
  }

  return (
    <div className="field">
      <span>{label}</span>
      {adding ? (
        <div className="inline">
          <input autoFocus value={draft} maxLength={80} placeholder={`New ${label.toLowerCase()}`} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit())} />
          <button type="button" className="mini" disabled={busy} onClick={commit}>Save</button>
          <button type="button" className="mini ghost" onClick={() => { setAdding(false); setError('') }}>Cancel</button>
        </div>
      ) : (
        <div className="chips" role="group" aria-label={label}>
          {items.map((item, index) => (
            <button
              type="button"
              key={item.id}
              className={'chip pick' + (value === item.id ? ' on' : '')}
              aria-pressed={value === item.id}
              onClick={() => onChange(item.id)}
            >
              {colored && <i className="cat-dot" style={{ backgroundColor: (index < CATEGORY_COLORS.length ? CATEGORY_COLORS[index] : OTHER_COLOR) }} />}
              {item.name}
            </button>
          ))}
          <button type="button" className="chip pick add-chip" onClick={() => setAdding(true)}>+ New</button>
        </div>
      )}
      {error && <small className="error">{error}</small>}
    </div>
  )
}

export default function AddExpenseSheet({ expense, lookups, currentUserId, onLookupAdded, onRefreshLookups, onClose, onSaved }) {
  const lastBank = readLastBank()
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '')
  const [category, setCategory] = useState(expense?.category_id ?? '')
  const [bank, setBank] = useState(expense?.bank_id ?? (lookups.banks.some((b) => b.id === lastBank) ? lastBank : ''))
  const [date, setDate] = useState(expense?.spent_on ?? today())
  const [paidBy, setPaidBy] = useState(expense?.paid_by ?? currentUserId)
  const [note, setNote] = useState(expense?.note ?? '')
  const [showDate, setShowDate] = useState(Boolean(expense) && expense.spent_on !== today() && expense.spent_on !== yesterday())
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const amt = Number(amount)
  const valid = amt > 0 && Number.isFinite(amt) && category && bank && paidBy && date
  const isOtherDate = date !== today() && date !== yesterday()

  async function submit(e) {
    e.preventDefault()
    if (!(amt > 0)) return setErr('Enter an amount greater than 0')
    if (!category) return setErr('Choose a category')
    if (!bank) return setErr('Choose a payment bank')
    if (!paidBy) return setErr('Choose who paid')
    setSaving(true); setErr('')
    try {
      const values = { amount: amt, category_id: category, bank_id: bank, paid_by: paidBy, spent_on: date, note: note.trim() || null }
      const savedExpense = expense
        ? await updateExpense(expense.id, values)
        : await addExpense(values)
      saveLastBank(bank)
      onSaved(savedExpense)
    } catch (e2) { setErr(e2.message || 'Could not save'); setSaving(false) }
  }

  return (
    <div className="backdrop edit-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="grab" />
        <div className="sheet-head">
          <h2>{expense ? 'Edit expense' : 'Add expense'}</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <label className="amount-field">
          <span className="currency" aria-hidden="true">₹</span>
          <input
            className="amount-input"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder="0"
            aria-label="Amount in rupees"
            autoFocus={!expense}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </label>

        <ChipSelect label="Category" table="categories" items={lookups.categories} value={category} onChange={setCategory} onAdded={onLookupAdded} colored />
        <ChipSelect label="Payment bank" table="banks" items={lookups.banks} value={bank} onChange={setBank} onAdded={onLookupAdded} />

        <div className="field">
          <span>Date</span>
          <div className="chips" role="group" aria-label="Date">
            <button type="button" className={'chip pick' + (date === today() ? ' on' : '')} aria-pressed={date === today()} onClick={() => { setDate(today()); setShowDate(false) }}>Today</button>
            <button type="button" className={'chip pick' + (date === yesterday() ? ' on' : '')} aria-pressed={date === yesterday()} onClick={() => { setDate(yesterday()); setShowDate(false) }}>Yesterday</button>
            <button type="button" className={'chip pick' + (isOtherDate ? ' on' : '')} aria-pressed={isOtherDate} onClick={() => setShowDate(true)}>{isOtherDate ? shortDate(date) : 'Pick date'}</button>
          </div>
          {showDate && <input type="date" aria-label="Expense date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} required />}
        </div>

        <div className="field">
          <div className="paid-by-head">
            <span>Paid by</span>
            <button type="button" className="refresh-members" onClick={onRefreshLookups}>Refresh members</button>
          </div>
          <div className="chips" role="group" aria-label="Paid by">
            {lookups.members.map((m) => (
              <button type="button" key={m.id} className={'chip pick' + (paidBy === m.id ? ' on' : '')} aria-pressed={paidBy === m.id} onClick={() => setPaidBy(m.id)}>
                <span className="avatar" aria-hidden="true">{initials(m.name)}</span>
                {m.name}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>Note (optional)</span>
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. weekly vegetables" />
        </label>

        {err && <p className="error" role="alert">{err}</p>}
        <div className="save-bar">
          <button className="save" disabled={saving || !valid}>
            {saving ? 'Saving…' : expense ? 'Save changes' : amt > 0 ? `Save ${money(amt)}` : 'Save expense'}
          </button>
        </div>
      </form>
    </div>
  )
}