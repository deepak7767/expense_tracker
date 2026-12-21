import { useEffect, useRef, useState } from 'react'
import { addLookup, deleteLookup, hideLookup, updateCategoryAppearance, updateLookup } from '../shared/db.js'
import DatePickerSheet from '../shared/DatePickerSheet.jsx'
import { CATEGORY_COLORS, categoryColor, categoryEmoji, categoryIcon } from '../shared/dashboardUtils.jsx'
import LongPressButton from '../shared/LongPressButton.jsx'
import NotesEditor from '../shared/NotesEditor.jsx'
import './AddExpense.css'

const CATEGORY_EMOJI_CHOICES = ['🍽️', '🛒', '🏠', '🚗', '⛽', '🛍️', '💡', '💊', '🎬', '✈️', '📚', '🏦', '🔁', '🎁', '🏋️', '🍕', '☕', '🐾', '🎮', '📦', '💰', '🎓', '🧾', '🏷️']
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

function LookupChoices({
  label, items, value, onChange, icon, adding, draft, setDraft, onStart, onCommit, onCancel,
  editingId, onRename, onRenameCommit, onRenameCancel, onDelete, busy, usage = {}, showAll, onToggleAll, currentUserId,
  showColor, colorDraft, setColorDraft, emojiDraft, setEmojiDraft,
}) {
  const [showMoreColors, setShowMoreColors] = useState(false)
  const rankedItems = [...items].sort((a, b) => (usage[b.id] || 0) - (usage[a.id] || 0) || a.name.localeCompare(b.name))
  const popularItems = rankedItems.slice(0, 3)
  const selectedIsOutsidePopular = value && !popularItems.some((item) => item.id === value)
  const visibleItems = showAll
    ? rankedItems
    : selectedIsOutsidePopular
      ? [...popularItems.slice(0, 2), rankedItems.find((item) => item.id === value)].filter(Boolean)
      : popularItems
  const editingItem = items.find((item) => item.id === editingId)
  const canEditName = Boolean(currentUserId && editingItem?.owner_id === currentUserId)
  const firstColors = CATEGORY_COLORS.slice(0, 8)
  const selectedColor = CATEGORY_COLORS.find((color) => color.value === colorDraft)
  const visibleColors = showMoreColors
    ? CATEGORY_COLORS
    : selectedColor && !firstColors.includes(selectedColor)
      ? [...firstColors, selectedColor]
      : firstColors

  return (
    <section>
      <h3>{label}</h3>
      {showColor && <p className="ax-category-hint">Long-press or press F2 to personalize a category.</p>}
      <div className="ax-chips ax-grid">
        {visibleItems.map((item) => editingId === item.id && !showColor ? (
          <div className="ax-newcat" key={item.id}>
            <input autoFocus value={draft} maxLength={80} aria-label={`Rename ${label.toLowerCase()}`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') { event.preventDefault(); onRenameCommit(item) }
                if (event.key === 'Escape') onRenameCancel()
              }}
            />
            <button type="button" className="ax-mini" disabled={busy || !draft.trim()} onClick={() => onRenameCommit(item)}>Save</button>
            <button type="button" className="ax-mini" disabled={busy} onClick={onRenameCancel}>Cancel</button>
            <button type="button" className="ax-mini ax-delete" disabled={busy} onClick={() => onDelete(item)}>Delete</button>
          </div>
        ) : (
          <LongPressButton
            key={item.id}
            className={`ax-chip ${value === item.id ? 'on' : ''}`}
            aria-pressed={value === item.id}
            title={currentUserId && item.owner_id === currentUserId
              ? `Select ${item.name}; long press or press F2 to edit category`
              : showColor
                ? `Select ${item.name}; long press or press F2 to personalize or hide this category`
                : !item.owner_id
                  ? `Select ${item.name}; long press to hide this bank from your choices`
                  : `Select ${item.name}; long press to check edit access`}
            onClick={() => onChange(item.id)}
            onLongPress={() => onRename(item)}
          >
            <span className="ax-ico">{showColor ? categoryIcon(item) : icon(item.name)}</span>{item.name}
          </LongPressButton>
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
        {rankedItems.length > 3 && (
          <button type="button" className="ax-chip ax-more" aria-expanded={showAll} onClick={onToggleAll}>
            {showAll ? 'Less' : 'More'}
          </button>
        )}
      </div>
      {showColor && editingItem && (
        <div className="ax-category-editor">
          <div className="ax-category-editor-heading">
            <div>
              <strong>{canEditName ? 'Edit category' : 'Personalize category'}</strong>
              <span>Choose an emoji and color just for you.</span>
            </div>
            <button type="button" className="ax-category-editor-close" onClick={onRenameCancel} disabled={busy} aria-label="Cancel category editing">✕</button>
          </div>
          {canEditName ? (
            <label className="ax-category-name">
              <span>Category name</span>
              <input autoFocus value={draft} maxLength={80} aria-label="Category name"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') { event.preventDefault(); onRenameCommit(editingItem) }
                  if (event.key === 'Escape') onRenameCancel()
                }}
              />
            </label>
          ) : (
            <div className="ax-category-display">
              <span>Category</span>
              <strong>{editingItem.name}</strong>
            </div>
          )}
          <div className="ax-category-emoji">
            <span className="ax-category-control-label">Emoji</span>
            <div className="ax-emoji-options" role="group" aria-label="Category emoji">
              {CATEGORY_EMOJI_CHOICES.map((emoji) => (
                <button key={emoji} type="button" aria-pressed={emojiDraft === emoji} aria-label={`Use ${emoji}`}
                  className={emojiDraft === emoji ? 'selected' : ''}
                  disabled={busy} onClick={() => setEmojiDraft(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
            <button type="button" className="ax-emoji-suggested" disabled={busy}
              onClick={() => setEmojiDraft(categoryEmoji(editingItem.name))}>
              Use suggested emoji
            </button>
          </div>
          <div className="ax-color-choice">
            <span>
              <strong>Chart color</strong>
              <small>Only your charts and views will change</small>
            </span>
            <div className="ax-color-options" role="group" aria-label="Category chart color">
              {visibleColors.map(({ name, value }) => (
                <button
                  key={value}
                  type="button"
                  className={colorDraft.toLowerCase() === value ? 'selected' : ''}
                  aria-label={`Use ${name.toLowerCase()} category color`}
                  aria-pressed={colorDraft.toLowerCase() === value}
                  title={name}
                  disabled={busy}
                  onClick={() => setColorDraft(value)}
                >
                  <span style={{ backgroundColor: value }} />
                </button>
              ))}
              {CATEGORY_COLORS.length > firstColors.length && (
                <button
                  type="button"
                  className="ax-color-more"
                  aria-expanded={showMoreColors}
                  aria-label={showMoreColors ? 'Show fewer category colors' : 'Show more category colors'}
                  onClick={() => setShowMoreColors((shown) => !shown)}
                >
                  {showMoreColors ? 'Fewer' : 'More'}
                </button>
              )}
            </div>
          </div>
          <div className="ax-category-editor-actions">
            {(canEditName || !editingItem.owner_id) && <button type="button" className="ax-category-delete" disabled={busy} onClick={() => onDelete(editingItem)}>Delete</button>}
            <span />
            <button type="button" className="ax-category-cancel" disabled={busy} onClick={onRenameCancel}>Cancel</button>
            <button type="button" className="ax-category-save" disabled={busy || (canEditName && !draft.trim())} onClick={() => onRenameCommit(editingItem)}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default function AddExpense({
  open,
  onClose,
  onSave,
  onDelete,
  initial,
  initialCategoryEditId = '',
  categories = [],
  banks = [],
  lookupUsage = { categories: {}, banks: {} },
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
  const [showNotes, setShowNotes] = useState(false)
  const [addingLookup, setAddingLookup] = useState('')
  const [newLookup, setNewLookup] = useState('')
  const [editingLookup, setEditingLookup] = useState(null)
  const [renameLookup, setRenameLookup] = useState('')
  const [renameColor, setRenameColor] = useState('')
  const [renameColorDirty, setRenameColorDirty] = useState(false)
  const [renameEmoji, setRenameEmoji] = useState('')
  const [renameEmojiDirty, setRenameEmojiDirty] = useState(false)
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [showAllBanks, setShowAllBanks] = useState(false)
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [lookupNotice, setLookupNotice] = useState('')
  const amountRef = useRef(null)
  const lookupNoticeTimer = useRef(null)

  useEffect(() => {
    if (!open) return
    clearTimeout(lookupNoticeTimer.current)
    const lastBank = readLastBank()
    setDone(false)
    setError('')
    setLookupNotice('')
    setBusy(false)
    setAddingLookup('')
    setNewLookup('')
    setEditingLookup(null)
    setRenameLookup('')
    setRenameColor('')
    setRenameColorDirty(false)
    setRenameEmoji('')
    setRenameEmojiDirty(false)
    setShowAllCategories(false)
    setShowAllBanks(false)
    setAmount(initial ? String(initial.amount ?? '') : '')
    const categoryToEdit = categories.find((item) => item.id === initialCategoryEditId)
    setCategory(initial?.category_id ?? initialCategoryEditId)
    setBank(initial?.bank_id ?? (banks.some((item) => item.id === lastBank) ? lastBank : ''))
    setDate(initial?.spent_on ?? today())
    setPaidBy(initial?.paid_by ?? currentUserId ?? '')
    setNote(initial?.note ?? '')
    setShowNotes(false)
    if (categoryToEdit) {
      setEditingLookup({ table: 'categories', id: categoryToEdit.id })
      setRenameLookup(categoryToEdit.name)
      setRenameColor(categoryToEdit.personal_color || categoryColor(categoryToEdit.id, categories))
      setRenameColorDirty(false)
      setRenameEmoji(categoryIcon(categoryToEdit))
      setRenameEmojiDirty(false)
    }
  }, [open]) // props are initialized when the keyed sheet opens

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  useEffect(() => () => clearTimeout(lookupNoticeTimer.current), [])

  if (!open) return null

  const handleLookupLongPress = (table, item) => {
    if (table === 'categories' || (currentUserId && item.owner_id === currentUserId)) {
      startRenameLookup(table, item)
      return
    }
    if (!item.owner_id) {
      removeLookup(table, item)
      return
    }
    setLookupNotice(`You can't edit this ${table === 'categories' ? 'category' : 'bank'}`)
    clearTimeout(lookupNoticeTimer.current)
    lookupNoticeTimer.current = setTimeout(() => setLookupNotice(''), 2200)
  }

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
      const row = await addLookup(table, name, currentUserId)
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

  const startRenameLookup = (table, item) => {
    setEditingLookup({ table, id: item.id })
    setRenameLookup(item.name)
    setRenameColor(table === 'categories' ? item.personal_color || categoryColor(item.id, categories) : '')
    setRenameColorDirty(false)
    setRenameEmoji(table === 'categories' ? categoryIcon(item) : '')
    setRenameEmojiDirty(false)
    setAddingLookup('')
    setNewLookup('')
  }

  const cancelRenameLookup = () => {
    setEditingLookup(null)
    setRenameLookup('')
    setRenameColor('')
    setRenameColorDirty(false)
    setRenameEmoji('')
    setRenameEmojiDirty(false)
  }

  const commitRenameLookup = async (item) => {
    const name = renameLookup.trim()
    const canEditName = currentUserId && item.owner_id === currentUserId
    if (busy || !editingLookup || (canEditName && !name)) return
    setBusy(true)
    setError('')
    try {
      if (canEditName && name !== item.name) await updateLookup(editingLookup.table, item.id, name)
      if (editingLookup.table === 'categories' && (renameColorDirty || renameEmojiDirty)) {
        const emoji = renameEmojiDirty ? renameEmoji : item.personal_emoji || categoryEmoji(name || item.name)
        await updateCategoryAppearance(item.id, currentUserId, renameColor, emoji)
      }
      await onLookupAdded?.()
      cancelRenameLookup()
    } catch (e) {
      setError(e.message || `Could not save ${editingLookup.table === 'categories' ? 'category' : 'bank'} changes`)
    } finally {
      setBusy(false)
    }
  }

  const removeLookup = async (table, item) => {
    const type = table === 'categories' ? 'category' : 'bank'
    const isDefault = !item.owner_id
    const relatedRecords = table === 'categories' ? 'expenses or goals' : 'expenses'
    const message = isDefault
      ? `Delete "${item.name}" from your ${type} choices? It will be hidden for you; existing expenses will keep it.`
      : `Delete "${item.name}"? Existing ${relatedRecords} that use it will prevent deletion.`
    if (!window.confirm(message)) return
    setBusy(true)
    setError('')
    try {
      if (isDefault) await hideLookup(table, item.id, currentUserId)
      else await deleteLookup(table, item.id, currentUserId)
      await onLookupAdded?.()
      if (table === 'categories') {
        setCategory((current) => current === item.id ? '' : current)
      } else {
        setBank((current) => current === item.id ? '' : current)
      }
      cancelRenameLookup()
    } catch (e) {
      setError(e.code === '23503'
        ? `Cannot delete this ${type} because existing ${relatedRecords} use it`
        : e.message || `Could not delete ${type}`)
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
  const categoryUsage = lookupUsage.categories
  const bankUsage = lookupUsage.banks

  return (
    <div className="ax-overlay" onClick={onClose}>
      <div className="ax-sheet" role="dialog" aria-modal="true" aria-labelledby="ax-title" onClick={(event) => event.stopPropagation()}>
        <div className="ax-grab" />
        <header className="ax-head">
          <div className="ax-head-main">
            <h2 id="ax-title">{editing ? 'Edit expense' : 'Add expense'}</h2>
            <button type="button" className="ax-note-toggle" aria-expanded={showNotes} aria-controls="ax-note-field" onClick={() => setShowNotes((shown) => !shown)}>
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M4 3.5h8l4 4v9H4v-13Z" />
                <path d="M12 3.5v4h4M7 11h6M7 14h6" />
              </svg>
              {showNotes ? 'Hide notes' : note ? 'Edit note' : 'Add note'}
            </button>
          </div>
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

              {showNotes && (
                <section className="ax-note-panel" id="ax-note-field">
                  <label htmlFor="ax-note-input">Notes <em>optional</em></label>
                  <NotesEditor
                    id="ax-note-input"
                    textareaClassName="ax-note"
                    value={note}
                    onChange={setNote}
                    maxLength={200}
                    placeholder="What was it for?"
                    ariaLabel="Expense notes"
                  />
                </section>
              )}

              <LookupChoices
                label="Category"
                items={categories}
                value={category}
                onChange={setCategory}
                icon={categoryEmoji}
                adding={addingLookup === 'category'}
                draft={newLookup}
                setDraft={setNewLookup}
                onStart={() => { setAddingLookup('category'); setNewLookup('') }}
                onCommit={commitLookup}
                onCancel={() => { setAddingLookup(''); setNewLookup('') }}
                editingId={editingLookup?.table === 'categories' ? editingLookup.id : ''}
                onRename={(item) => handleLookupLongPress('categories', item)}
                onRenameCommit={commitRenameLookup}
                showColor
                colorDraft={renameColor}
                setColorDraft={(color) => { setRenameColor(color); setRenameColorDirty(true) }}
                emojiDraft={renameEmoji}
                setEmojiDraft={(emoji) => { setRenameEmoji(emoji); setRenameEmojiDirty(true) }}
                onDelete={(item) => removeLookup('categories', item)}
                onRenameCancel={cancelRenameLookup}
                busy={busy}
                usage={categoryUsage}
                showAll={showAllCategories}
                onToggleAll={() => setShowAllCategories((shown) => !shown)}
                currentUserId={currentUserId}
              />

              <section>
                <h3>Date</h3>
                <div className="ax-seg">
                  <button type="button" className={quick === 'today' ? 'on' : ''} onClick={() => setDate(today())}>Today</button>
                  <button type="button" className={quick === 'yesterday' ? 'on' : ''} onClick={() => setDate(yesterday())}>Yesterday</button>
                  <button
                    type="button"
                    className={`ax-date-picker ${quick === 'custom' ? 'on' : ''}`}
                    onClick={() => setDatePickerOpen(true)}
                  >
                    {quick === 'custom' ? fmtDate(date) : '📅 Pick'}
                  </button>
                </div>
                <DatePickerSheet
                  open={datePickerOpen}
                  value={date}
                  max={today()}
                  title="Choose expense date"
                  onChange={(value) => setDate(value)}
                  onClose={() => setDatePickerOpen(false)}
                />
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
                editingId={editingLookup?.table === 'banks' ? editingLookup.id : ''}
                onRename={(item) => handleLookupLongPress('banks', item)}
                onRenameCommit={commitRenameLookup}
                onDelete={(item) => removeLookup('banks', item)}
                onRenameCancel={cancelRenameLookup}
                busy={busy}
                usage={bankUsage}
                showAll={showAllBanks}
                onToggleAll={() => setShowAllBanks((shown) => !shown)}
                currentUserId={currentUserId}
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
        {lookupNotice && <div className="ax-lookup-notice" role="status">{lookupNotice}</div>}
      </div>
    </div>
  )
}
