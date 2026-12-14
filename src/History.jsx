import { useMemo, useState } from 'react'
import { categoryColor, EmptyState, fmt } from './dashboardUtils.jsx'

function dayLabel(date, today) {
  if (date === today) return 'Today'
  const yesterday = new Date(`${today}T00:00:00`)
  yesterday.setDate(yesterday.getDate() - 1)
  const offset = yesterday.getTimezoneOffset()
  const yesterdayISO = new Date(yesterday.getTime() - offset * 60000).toISOString().slice(0, 10)
  if (date === yesterdayISO) return 'Yesterday'
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

function csvCell(value) {
  let text = String(value ?? '')
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export default function History({
  history,
  loading,
  error,
  deletingId,
  lookups,
  userId,
  today,
  initialDate,
  onClose,
  onEdit,
  onDelete,
}) {
  const [search, setSearch] = useState('')
  const [minimumAmount, setMinimumAmount] = useState('')
  const [maximumAmount, setMaximumAmount] = useState('')
  const [bankId, setBankId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [dateFrom, setDateFrom] = useState(initialDate)
  const [dateTo, setDateTo] = useState(initialDate)
  const name = (list, id) => list.find((item) => item.id === id)?.name ?? '—'

  const filteredHistory = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    const min = minimumAmount === '' ? null : Number(minimumAmount)
    const max = maximumAmount === '' ? null : Number(maximumAmount)
    return [...history]
      .filter((expense) => {
        const noteMatches = !query || (expense.note || '').toLocaleLowerCase().includes(query)
        const amount = Number(expense.amount)
        return noteMatches &&
          (min === null || amount >= min) &&
          (max === null || amount <= max) &&
          (!bankId || expense.bank_id === bankId) &&
          (!categoryId || expense.category_id === categoryId) &&
          (!dateFrom || expense.spent_on >= dateFrom) &&
          (!dateTo || expense.spent_on <= dateTo)
      })
      .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || String(b.created_at || '').localeCompare(String(a.created_at || '')))
  }, [history, search, minimumAmount, maximumAmount, bankId, categoryId, dateFrom, dateTo])

  const historyGroups = useMemo(() => {
    const groups = []
    for (const item of filteredHistory) {
      const last = groups[groups.length - 1]
      if (last && last.date === item.spent_on) {
        last.items.push(item)
        last.total += Number(item.amount)
      } else {
        groups.push({ date: item.spent_on, items: [item], total: Number(item.amount) })
      }
    }
    return groups
  }, [filteredHistory])

  function exportCsv() {
    const header = ['Date', 'Note', 'Amount (INR)', 'Category', 'Bank', 'Paid by', 'Added by']
    const rows = filteredHistory.map((expense) => [
      expense.spent_on,
      expense.note,
      Number(expense.amount).toFixed(2),
      name(lookups.categories, expense.category_id),
      name(lookups.banks, expense.bank_id),
      name(lookups.members, expense.paid_by),
      name(lookups.members, expense.created_by),
    ])
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `expenses-${today}.csv`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const hasFilters = search || minimumAmount || maximumAmount || bankId || categoryId || dateFrom || dateTo

  return (
    <div className="backdrop" onClick={onClose}>
      <section className="history-dialog" role="dialog" aria-modal="true" aria-labelledby="history-title" onClick={(event) => event.stopPropagation()}>
        <div className="grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="history-title">Transaction history</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="history-toolbar">
          <p className="muted">{filteredHistory.length} {filteredHistory.length === 1 ? 'transaction' : 'transactions'}</p>
          <button type="button" className="mini ghost" onClick={exportCsv} disabled={loading || filteredHistory.length === 0}>Export CSV</button>
        </div>
        <div className="history-filters" aria-label="Filter transaction history">
          <label className="field history-search">
            <span>Search notes</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search note text" />
          </label>
          <label className="field">
            <span>Minimum amount (₹)</span>
            <input type="number" min="0" step="0.01" value={minimumAmount} onChange={(event) => setMinimumAmount(event.target.value)} />
          </label>
          <label className="field">
            <span>Maximum amount (₹)</span>
            <input type="number" min="0" step="0.01" value={maximumAmount} onChange={(event) => setMaximumAmount(event.target.value)} />
          </label>
          <label className="field">
            <span>Bank</span>
            <select value={bankId} onChange={(event) => setBankId(event.target.value)}>
              <option value="">All banks</option>
              {lookups.banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Category</span>
            <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">All categories</option>
              {lookups.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>From</span>
            <input type="date" value={dateFrom} max={dateTo || today} onChange={(event) => setDateFrom(event.target.value)} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" value={dateTo} min={dateFrom} max={today} onChange={(event) => setDateTo(event.target.value)} />
          </label>
          {hasFilters && (
            <button type="button" className="mini ghost history-clear" onClick={() => {
              setSearch('')
              setMinimumAmount('')
              setMaximumAmount('')
              setBankId('')
              setCategoryId('')
              setDateFrom('')
              setDateTo('')
            }}>
              Clear filters
            </button>
          )}
        </div>
        {loading ? (
          <div className="skeleton show sk-md" aria-label="Loading transactions" />
        ) : history.length === 0 ? (
          <EmptyState text="No transactions yet." />
        ) : filteredHistory.length === 0 ? (
          <EmptyState text="No transactions match these filters." />
        ) : (
          <div className="history-groups">
            {historyGroups.map((group) => (
              <section key={group.date} className="history-group" aria-label={dayLabel(group.date, today)}>
                <div className="history-group-head">
                  <span>{dayLabel(group.date, today)}</span>
                  <span>{fmt(group.total)}</span>
                </div>
                <ul className="history-list">
                  {group.items.map((expense) => {
                    const color = categoryColor(expense.category_id, lookups.categories)
                    const categoryName = name(lookups.categories, expense.category_id)
                    return (
                      <li key={expense.id} className="history-item">
                        <span className="history-badge" style={{ backgroundColor: `${color}26`, color }} aria-hidden="true">{categoryName.slice(0, 1).toUpperCase()}</span>
                        <div className="history-details">
                          <strong>{categoryName}</strong>
                          <small>{name(lookups.banks, expense.bank_id)} · Paid by {name(lookups.members, expense.paid_by)}</small>
                          {expense.note && <small>{expense.note}</small>}
                          {expense.created_by !== userId && <small>Added by another member</small>}
                        </div>
                        <div className="history-right">
                          <span className="amt">{fmt(expense.amount)}</span>
                          {expense.created_by === userId && (
                            <div className="history-actions">
                              <button type="button" className="icon-action" onClick={() => onEdit(expense)} aria-label="Edit expense" title="Edit expense">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="m16 4 4 4" />
                                  <path d="M4 20l4.25-.85L19 8.4a2.12 2.12 0 0 0-3-3L5.25 16.15 4 20Z" />
                                </svg>
                              </button>
                              <button type="button" className="icon-action danger" disabled={deletingId === expense.id} onClick={() => onDelete(expense)} aria-label={deletingId === expense.id ? 'Deleting expense' : 'Delete expense'} title="Delete expense">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M3 6h18" />
                                  <path d="M8 6V4h8v2" />
                                  <path d="m19 6-1 14H6L5 6" />
                                  <path d="M10 11v5M14 11v5" />
                                </svg>
                              </button>
                            </div>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
