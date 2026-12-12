import { useState } from 'react'
import { addExpense, addLookup, updateExpense } from './db.js'
import Dropdown from './Dropdown.jsx'

const today = () => {
  const d = new Date()
  const off = d.getTimezoneOffset()
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10)
}

// Select with an inline "+ Add new…" option so categories/banks aren't duplicated.
function LookupSelect({ label, table, items, value, onChange, onAdded }) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)

  async function commit() {
    if (!draft.trim()) return setAdding(false)
    setBusy(true)
    try {
      const row = await addLookup(table, draft)
      await onAdded()
      onChange(row.id)
      setAdding(false); setDraft('')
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
          <button type="button" className="mini ghost" onClick={() => setAdding(false)}>Cancel</button>
        </div>
      ) : (
        <Dropdown
          label={label}
          value={value}
          onChange={(nextValue) => (nextValue === '__new' ? setAdding(true) : onChange(nextValue))}
          placeholder={`Select ${label.toLowerCase()}`}
          required
          options={[
            ...items.map((item) => ({ value: item.id, label: item.name })),
            { value: '__new', label: '+ Add new…' },
          ]}
        />
      )}
    </div>
  )
}

export default function AddExpenseSheet({ expense, lookups, currentUserId, onLookupAdded, onRefreshLookups, onClose, onSaved }) {
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '')
  const [category, setCategory] = useState(expense?.category_id ?? '')
  const [bank, setBank] = useState(expense?.bank_id ?? '')
  const [date, setDate] = useState(expense?.spent_on ?? today())
  const [paidBy, setPaidBy] = useState(expense?.paid_by ?? currentUserId)
  const [note, setNote] = useState(expense?.note ?? '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e) {
    e.preventDefault()
    const amt = Number(amount)
    if (!(amt > 0)) return setErr('Enter an amount greater than 0')
    if (!category || !bank || !paidBy) return setErr('Please fill all fields')
    setSaving(true); setErr('')
    try {
      const values = { amount: amt, category_id: category, bank_id: bank, paid_by: paidBy, spent_on: date, note: note.trim() || null }
      if (expense) await updateExpense(expense.id, values)
      else await addExpense(values)
      onSaved()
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

        <label className="field">
          <span>Amount (₹)</span>
          <input className="big" type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" autoFocus
            value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </label>

        <LookupSelect label="Category" table="categories" items={lookups.categories} value={category} onChange={setCategory} onAdded={onLookupAdded} />
        <LookupSelect label="Payment bank" table="banks" items={lookups.banks} value={bank} onChange={setBank} onAdded={onLookupAdded} />

        <label className="field">
          <span>Date</span>
          <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required />
        </label>

        <div className="field">
          <div className="paid-by-head">
            <span>Paid by</span>
            <button type="button" className="refresh-members" onClick={onRefreshLookups}>Refresh members</button>
          </div>
          <div className="chips">
            {lookups.members.map((m) => (
              <button type="button" key={m.id} className={'chip' + (paidBy === m.id ? ' on' : '')} onClick={() => setPaidBy(m.id)}>{m.name}</button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. weekly vegetables" />
        </label>

        {err && <p className="error">{err}</p>}
        <button className="save" disabled={saving}>{saving ? 'Saving…' : expense ? 'Save changes' : 'Save expense'}</button>
      </form>
    </div>
  )
}
