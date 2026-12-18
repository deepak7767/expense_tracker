import { useEffect, useRef, useState } from 'react'
import { addLookup } from './db.js'
import './AddExpense.css'

const ICONS = {
  food: '🍽️', groceries: '🛒', rent: '🏠', transport: '🚗', fuel: '⛽',
  shopping: '🛍️', bills: '💡', utilities: '💡', health: '💊', medical: '💊',
  entertainment: '🎬', travel: '✈️', education: '📚', emi: '🏦', subscriptions: '🔁',
  gifts: '🎁', fitness: '🏋️', dining: '🍕', coffee: '☕', other: '🧾',
}
const iconFor = (name = '') => {
  const key = Object.keys(ICONS).find((item) => name.toLowerCase().includes(item))
  return ICONS[key] || '🏷️'
}
const iso = (date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return localDate.toISOString().slice(0, 10)
}
const today = () => iso(new Date())
const yesterday = () => {
  const date = new Date()
  date.setDate(date.getDate() - 1)
  return iso(date)
}
const fmtDate = (value) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, day))
}
const LAST_BANK_KEY = 'spendly:lastBank'
const readLastBank = () => {
  try { return localStorage.getItem(LAST_BANK_KEY) || '' } catch { return '' }
}
const saveLastBank = (id) => {
  try { localStorage.setItem(LAST_BANK_KEY, id) } catch { /* Storage is optional. */ }
}
const money = (value) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  maximumFractionDigits: 2,
}).format(value)
const initials = (value) => (value || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()

function LookupChoices({ label, items, value, onChange, icon, adding, draft, setDraft, onStart, onCommit, onCancel }) {
  return (
    <section>
      <h3>{label}</h3>
      <div className="ax-chips ax-grid">
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`ax-chip ${value === item.id ? 'on' : ''}`}
            aria-pressed={value === item.id}
            onClick={() => onChange(item.id)}
          >
            <span className="ax-ico">{icon(item.name)}</span>{item.name}
          </button>
        ))}
        {adding ? (
          <div className="ax-newcat">
            <input
              autoFocus
              value={draft}
              maxLength={80}
              placeholder={`New ${label.toLowerCase()}`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onCommit()
                }
                if (event.key === 'Escape') onCancel()
              }}
            />
            <button type="button" className="ax-mini" disabled={!draft.trim()} onClick={onCommit}>Save</button>
            <button type="button" className="ax-mini" onClick={onCancel}>Cancel</button>
          </div>
        ) : (
          <button type="button" className="ax-chip ax-add" onClick={onStart}>＋ New</button>
        )}
      </div>
    </section>
  )
}

export default function AddExpense({
  open,
  onClose,
  onSave,
  onDelete,
  initial,
  categories = [],
  banks = [],
  payers = [],
  currentUserId,
  onLookupAdded,
  onRefreshLookups,
}) {
  const editing = Boolean(initial?.id)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [bank, setBank] = useState('')
  const [date, setDate] = useState(today())
  const [paidBy, setPaidBy] = useState('')
  const [note, setNote] = useState('')
  const [addingLookup, setAddingLookup] = useState('')
  const [newLookup, setNewLookup] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const amountRef = useRef(null)
  const dateRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const lastBank = readLastBank()
    setDone(false)
    setError('')
    setBusy(false)
    setAddingLookup('')
    setNewLookup('')
    setAmount(initial ? String(initial.amount ?? '') : '')
    setCategory(initial?.category_id ?? '')
    setBank(initial?.bank_id ?? (banks.some((item) => item.id === lastBank) ? lastBank : ''))
    setDate(initial?.spent_on ?? today())
    setPaidBy(initial?.paid_by ?? currentUserId ?? '')
    setNote(initial?.note ?? '')
    const timer = setTimeout(() => !initial && amountRef.current?.focus(), 350)
    return () => clearTimeout(timer)
  }, [open]) // props are initialized when the keyed sheet opens

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  if (!open) return null

  const amt = Number(amount)
  const valid = Number.isFinite(amt) && amt > 0 && category && bank && paidBy && date
  const onAmount = (value) => {
    let cleaned = value.replace(/[^0-9.]/g, '')
    const [whole, ...decimals] = cleaned.split('.')
    cleaned = decimals.length ? `${whole}.${decimals.join('').slice(0, 2)}` : whole
    setAmount(cleaned)
  }

  const commitLookup = async () => {
    const name = newLookup.trim()
    if (!name || busy) return
    setBusy(true)
    setError('')
    try {
      const table = addingLookup === 'category' ? 'categories' : 'banks'
      const row = await addLookup(table, name)
      await onLookupAdded?.()
      if (table === 'categories') setCategory(row.id)
      else setBank(row.id)
      setAddingLookup('')
      setNewLookup('')
    } catch (e) {
      setError(e.message || `Could not add ${addingLookup}`)
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    if (!valid || busy) {
      setError(!Number.isFinite(amt) || amt <= 0
        ? 'Enter an amount greater than 0'
        : !category ? 'Choose a category'
          : !bank ? 'Choose a payment bank'
            : !paidBy ? 'Choose who paid' : 'Choose a date')
      return
    }
    setBusy(true)
    setError('')
    try {
      const saved = await onSave({
        amount: amt,
        category_id: category,
        bank_id: bank,
        spent_on: date,
        paid_by: paidBy,
        note: note.trim() || null,
      })
      saveLastBank(bank)
      setDone(true)
      setTimeout(onClose, 900)
      return saved
    } catch (e) {
      setError(e.message || "Couldn't save. Try again.")
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('Delete this expense? This action cannot be undone.')) return
    setBusy(true)
    setError('')
    try {
      await onDelete(initial.id)
      onClose()
    } catch (e) {
      setError(e.message || "Couldn't delete.")
      setBusy(false)
    }
  }

  const quick = date === today() ? 'today' : date === yesterday() ? 'yesterday' : 'custom'

  return (
    <div className="ax-overlay" onClick={onClose}>
      <div className="ax-sheet" role="dialog" aria-modal="true" aria-labelledby="ax-title" onClick={(event) => event.stopPropagation()}>
        <div className="ax-grab" />
        <header className="ax-head">
          <h2 id="ax-title">{editing ? 'Edit expense' : 'Add expense'}</h2>
          <button type="button" className="ax-x" onClick={onClose} aria-label="Close">✕</button>
        </header>

        {done ? (
          <div className="ax-done" role="status">
            <div className="ax-check">✓</div>
            <p>{editing ? 'Updated' : 'Saved'}</p>
          </div>
        ) : (
          <>
            <div className="ax-body">
              <label className="ax-amount" onClick={() => amountRef.current?.focus()}>
                <span className="ax-rupee" aria-hidden="true">₹</span>
                <input
                  ref={amountRef}
                  inputMode="decimal"
                  placeholder="0"
                  value={amount}
                  onChange={(event) => onAmount(event.target.value)}
                  aria-label="Amount in rupees"
                />
              </label>

              <LookupChoices
                label="Category"
                items={categories}
                value={category}
                onChange={setCategory}
                icon={iconFor}
                adding={addingLookup === 'category'}
                draft={newLookup}
                setDraft={setNewLookup}
                onStart={() => { setAddingLookup('category'); setNewLookup('') }}
                onCommit={commitLookup}
                onCancel={() => { setAddingLookup(''); setNewLookup('') }}
              />

              <section>
                <h3>Date</h3>
                <div className="ax-seg">
                  <button type="button" className={quick === 'today' ? 'on' : ''} onClick={() => setDate(today())}>Today</button>
                  <button type="button" className={quick === 'yesterday' ? 'on' : ''} onClick={() => setDate(yesterday())}>Yesterday</button>
                  <button
                    type="button"
                    className={quick === 'custom' ? 'on' : ''}
                    onClick={() => (dateRef.current?.showPicker ? dateRef.current.showPicker() : dateRef.current?.click())}
                  >
                    {quick === 'custom' ? fmtDate(date) : '📅 Pick'}
                  </button>
                  <input
                    ref={dateRef}
                    type="date"
                    className="ax-date-hidden"
                    value={date}
                    max={today()}
                    onChange={(event) => event.target.value && setDate(event.target.value)}
                    aria-label="Expense date"
                  />
                </div>
              </section>

              <LookupChoices
                label="Paid from"
                items={banks}
                value={bank}
                onChange={setBank}
                icon={() => '🏦'}
                adding={addingLookup === 'bank'}
                draft={newLookup}
                setDraft={setNewLookup}
                onStart={() => { setAddingLookup('bank'); setNewLookup('') }}
                onCommit={commitLookup}
                onCancel={() => { setAddingLookup(''); setNewLookup('') }}
              />

              <section>
                <div className="ax-section-head">
                  <h3>Paid by</h3>
                  {onRefreshLookups && <button type="button" className="ax-refresh" onClick={onRefreshLookups}>Refresh members</button>}
                </div>
                <div className="ax-who" role="group" aria-label="Paid by">
                  {payers.map((payer) => (
                    <button
                      type="button"
                      key={payer.id}
                      className={paidBy === payer.id ? 'on' : ''}
                      aria-pressed={paidBy === payer.id}
                      onClick={() => setPaidBy(payer.id)}
                    >
                      <span className="ax-avatar">{initials(payer.name)}</span>{payer.name}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <h3>Note <em>optional</em></h3>
                <input
                  className="ax-note"
                  value={note}
                  maxLength={200}
                  placeholder="What was it for?"
                  onChange={(event) => setNote(event.target.value)}
                />
              </section>
            </div>

            <footer className="ax-foot">
              {error && <div className="ax-err" role="alert">{error}</div>}
              <div className="ax-actions">
                {editing && onDelete && (
                  <button type="button" className="ax-del" onClick={remove} disabled={busy} aria-label="Delete expense">🗑</button>
                )}
                <button type="button" className={`ax-save ${valid ? 'ready' : ''}`} onClick={submit} disabled={busy}>
                  {busy ? 'Saving…' : editing ? 'Save changes' : amt > 0 ? `Add ${money(amt)}` : 'Add expense'}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}
