import { useMemo, useRef, useState, useEffect } from 'react'
import { NoteContent } from '../shared/NotesEditor.jsx'
import { categoryColor, categoryIcon, EmptyState, fmt } from '../shared/dashboardUtils.jsx'
import DatePickerSheet from '../shared/DatePickerSheet.jsx'
import { getExpensePage, getExpenses } from '../shared/db.js'

const isoDate = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const addDays = (iso, amount) => {
  const date = new Date(`${iso}T00:00:00`)
  date.setDate(date.getDate() + amount)
  return isoDate(date)
}
const shortDate = (iso) => {
  const [year, month, day] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

function dayLabel(date, today) {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

function csvCell(value) {
  let text = String(value ?? '')
  if (/^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const SearchIcon = () => <Svg><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>
const FilterIcon = () => <Svg><path d="M4 6h16M7 12h10M10 18h4" /></Svg>
const DownloadIcon = () => <Svg><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></Svg>
const EditIcon = () => <Svg><path d="m16 4 4 4" /><path d="M4 20l4.25-.85L19 8.4a2.12 2.12 0 0 0-3-3L5.25 16.15 4 20Z" /></Svg>
const TrashIcon = () => <Svg><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v5M14 11v5" /></Svg>

export default function History({
  reloadToken,
  deletingId,
  lookups,
  userId,
  today,
  initialDate,
  initialCategoryId = '',
  initialPaidById = '',
  initialBank = null,
  onClose,
  onEdit,
  onDelete,
}) {
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [totalCount, setTotalCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const requestVersion = useRef(0)
  const [search, setSearch] = useState('')
  const [minimumAmount, setMinimumAmount] = useState('')
  const [maximumAmount, setMaximumAmount] = useState('')
  const [bankId, setBankId] = useState(initialBank?.bankId ?? '')
  const [categoryId, setCategoryId] = useState(initialCategoryId)
  const [paidById, setPaidById] = useState(initialPaidById)
  const [dateFrom, setDateFrom] = useState(initialBank?.from ?? initialDate)
  const [dateTo, setDateTo] = useState(initialBank?.to ?? initialDate)
  const [datePickerField, setDatePickerField] = useState('')
  const [panelOpen, setPanelOpen] = useState(false)
  const name = (list, id) => list.find((item) => item.id === id)?.name ?? '—'

  const filters = {
    search,
    minimumAmount,
    maximumAmount,
    bankId,
    categoryId,
    paidById,
    startDate: dateFrom,
    endDate: dateTo,
  }

  useEffect(() => {
    const version = ++requestVersion.current
    setHistory([])
    setTotalCount(0)
    setHasMore(false)
    setLoading(true)
    setHistoryError('')
    const timer = window.setTimeout(async () => {
      try {
        const page = await getExpensePage(filters, 0)
        if (version !== requestVersion.current) return
        setHistory(page.expenses)
        setTotalCount(page.count ?? page.expenses.length)
        setHasMore(page.expenses.length < (page.count ?? page.expenses.length))
      } catch (e) {
        if (version === requestVersion.current) setHistoryError(e.message || 'Could not load transaction history')
      } finally {
        if (version === requestVersion.current) setLoading(false)
      }
    }, search.trim() ? 200 : 0)
    return () => {
      window.clearTimeout(timer)
      if (requestVersion.current === version) requestVersion.current += 1
    }
  }, [search, minimumAmount, maximumAmount, bankId, categoryId, paidById, dateFrom, dateTo, reloadToken, retryCount])

  async function loadMore() {
    if (loading || !hasMore) return
    const version = requestVersion.current
    setLoading(true)
    setHistoryError('')
    try {
      const page = await getExpensePage(filters, history.length)
      if (version !== requestVersion.current) return
      setHistory((current) => [...current, ...page.expenses])
      setHasMore(history.length + page.expenses.length < (page.count ?? totalCount))
      setTotalCount(page.count ?? totalCount)
    } catch (e) {
      if (version === requestVersion.current) setHistoryError(e.message || 'Could not load more transactions')
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  async function deleteExpenseRow(expense) {
    try {
      const deleted = await onDelete(expense)
      if (!deleted) return
      setHistory((current) => current.filter((item) => item.id !== expense.id))
      setTotalCount((count) => Math.max(0, count - 1))
    } catch (e) {
      setHistoryError(e.message || 'Could not delete expense')
    }
  }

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
          (!paidById || expense.paid_by === paidById) &&
          (!dateFrom || expense.spent_on >= dateFrom) &&
          (!dateTo || expense.spent_on <= dateTo)
      })
      .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || String(b.created_at || '').localeCompare(String(a.created_at || '')))
  }, [history, search, minimumAmount, maximumAmount, bankId, categoryId, paidById, dateFrom, dateTo])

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

  async function exportCsv() {
    setExporting(true)
    setHistoryError('')
    try {
      const allMatchingExpenses = await getExpenses(filters)
      exportRows(allMatchingExpenses)
    } catch (e) {
      setHistoryError(e.message || 'Could not export transactions')
    } finally {
      setExporting(false)
    }
  }

  function exportRows(expenses) {
    const header = ['Date', 'Note', 'Amount (INR)', 'Category', 'Bank', 'Paid by', 'Added by']
    const rows = expenses.map((expense) => [
      expense.spent_on,
      expense.note,
      Number(expense.amount).toFixed(2),
      name(lookups.categories, expense.category_id),
      name(lookups.banks, expense.bank_id),
      name(lookups.members, expense.paid_by),
      name(lookups.members, expense.created_by),
    ])
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `expenses-${today}.csv`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const clearDates = () => { setDateFrom(''); setDateTo('') }
  const clearAmounts = () => { setMinimumAmount(''); setMaximumAmount('') }
  const clearAll = () => {
    setSearch('')
    setBankId('')
    setCategoryId('')
    setPaidById('')
    clearAmounts()
    clearDates()
  }

  const datePresets = [
    { id: 'today', label: 'Today', from: today, to: today },
    { id: 'week', label: 'Last 7 days', from: addDays(today, -6), to: today },
    { id: 'month', label: 'This month', from: `${today.slice(0, 7)}-01`, to: today },
  ]
  const activePreset = datePresets.find((preset) => preset.from === dateFrom && preset.to === dateTo)

  const dateText = dateFrom && dateTo
    ? dateFrom === dateTo ? shortDate(dateFrom) : `${shortDate(dateFrom)} – ${shortDate(dateTo)}`
    : dateFrom ? `From ${shortDate(dateFrom)}` : dateTo ? `Until ${shortDate(dateTo)}` : ''
  const amountText = minimumAmount !== '' && maximumAmount !== ''
    ? `${fmt(minimumAmount)} – ${fmt(maximumAmount)}`
    : minimumAmount !== '' ? `Over ${fmt(minimumAmount)}` : maximumAmount !== '' ? `Under ${fmt(maximumAmount)}` : ''

  // Filters other than the search box, shown as removable chips while the panel is closed.
  const activeFilters = [
    categoryId && { key: 'category', label: name(lookups.categories, categoryId), color: categoryColor(categoryId, lookups.categories), clear: () => setCategoryId('') },
    paidById && { key: 'paid-by', label: `Paid by ${name(lookups.members, paidById)}`, clear: () => setPaidById('') },
    bankId && { key: 'bank', label: name(lookups.banks, bankId), clear: () => setBankId('') },
    amountText && { key: 'amount', label: amountText, clear: clearAmounts },
    dateText && { key: 'date', label: dateText, clear: clearDates },
  ].filter(Boolean)
  const hasFilters = activeFilters.length > 0 || search.trim() !== ''

  return (
    <div className="backdrop history-backdrop" onClick={onClose}>
      <section className={`history-dialog${panelOpen ? ' filtering' : ''}`} role="dialog" aria-modal="true" aria-labelledby="history-title" onClick={(event) => event.stopPropagation()}>
        <div className="hx-top">
          <div className="grab" aria-hidden="true" />
          <div className="sheet-head">
            <h2 id="history-title">History</h2>
            <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
          </div>

          <div className="hx-bar">
            <label className="hx-search">
              <SearchIcon />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notes" aria-label="Search notes" />
            </label>
            <button
              type="button"
              className={`hx-btn${panelOpen || activeFilters.length ? ' on' : ''}`}
              onClick={() => setPanelOpen((open) => !open)}
              aria-expanded={panelOpen}
              aria-controls="history-filter-panel"
              aria-label={activeFilters.length ? `Filters, ${activeFilters.length} active` : 'Filters'}
              title="Filters"
            >
              <FilterIcon />
              {activeFilters.length > 0 && <span className="hx-badge" aria-hidden="true">{activeFilters.length}</span>}
            </button>
            <button type="button" className="hx-btn" onClick={exportCsv} disabled={loading || exporting || totalCount === 0} aria-label="Export CSV" title={exporting ? 'Exporting CSV' : 'Export CSV'}>
              <DownloadIcon />
            </button>
          </div>

          {panelOpen ? (
            <div className="hx-panel" id="history-filter-panel" aria-label="Filter transaction history">
              <div className="hx-group-block">
                <span className="hx-label">Date</span>
                <div className="hx-chips">
                  {datePresets.map((preset) => (
                    <button key={preset.id} type="button" className={`hx-chip${activePreset?.id === preset.id ? ' on' : ''}`} aria-pressed={activePreset?.id === preset.id}
                      onClick={() => { if (activePreset?.id === preset.id) clearDates(); else { setDateFrom(preset.from); setDateTo(preset.to) } }}>
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="hx-pair">
                  <button type="button" className="hx-date-button" onClick={() => setDatePickerField('from')}>
                    <span>From</span>
                    <strong>{dateFrom ? shortDate(dateFrom) : 'Choose date'}</strong>
                  </button>
                  <button type="button" className="hx-date-button" onClick={() => setDatePickerField('to')}>
                    <span>To</span>
                    <strong>{dateTo ? shortDate(dateTo) : 'Choose date'}</strong>
                  </button>
                </div>
                <DatePickerSheet
                  open={Boolean(datePickerField)}
                  value={datePickerField === 'from' ? dateFrom : dateTo}
                  min={datePickerField === 'to' ? dateFrom : undefined}
                  max={datePickerField === 'from' ? (dateTo || today) : today}
                  title={datePickerField === 'from' ? 'Choose start date' : 'Choose end date'}
                  onChange={(value) => datePickerField === 'from' ? setDateFrom(value) : setDateTo(value)}
                  onClose={() => setDatePickerField('')}
                />
              </div>

              <div className="hx-group-block">
                <span className="hx-label">Category</span>
                <div className="hx-chips scroll">
                  <button type="button" className={`hx-chip${categoryId === '' ? ' on' : ''}`} aria-pressed={categoryId === ''} onClick={() => setCategoryId('')}>All</button>
                  {lookups.categories.filter((category) => !category.hidden || category.id === categoryId).map((category) => (
                    <button key={category.id} type="button" className={`hx-chip${categoryId === category.id ? ' on' : ''}`} aria-pressed={categoryId === category.id}
                      onClick={() => setCategoryId(categoryId === category.id ? '' : category.id)}>
                      <i style={{ backgroundColor: categoryColor(category.id, lookups.categories) }} />
                      <span aria-hidden="true">{categoryIcon(category)}</span>
                      {category.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hx-group-block">
                <span className="hx-label">Bank</span>
                <div className="hx-chips scroll">
                  <button type="button" className={`hx-chip${bankId === '' ? ' on' : ''}`} aria-pressed={bankId === ''} onClick={() => setBankId('')}>All</button>
                  {lookups.banks.filter((bank) => !bank.hidden || bank.id === bankId).map((bank) => (
                    <button key={bank.id} type="button" className={`hx-chip${bankId === bank.id ? ' on' : ''}`} aria-pressed={bankId === bank.id}
                      onClick={() => setBankId(bankId === bank.id ? '' : bank.id)}>
                      {bank.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hx-group-block">
                <span className="hx-label">Paid by</span>
                <div className="hx-chips scroll">
                  <button type="button" className={`hx-chip${paidById === '' ? ' on' : ''}`} aria-pressed={paidById === ''} onClick={() => setPaidById('')}>All</button>
                  {lookups.members.map((member) => (
                    <button key={member.id} type="button" className={`hx-chip${paidById === member.id ? ' on' : ''}`} aria-pressed={paidById === member.id} onClick={() => setPaidById(paidById === member.id ? '' : member.id)}>
                      {member.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="hx-group-block">
                <span className="hx-label">Amount</span>
                <div className="hx-pair">
                  <label><span>Min (₹)</span><input type="number" inputMode="decimal" min="0" step="0.01" value={minimumAmount} onChange={(event) => setMinimumAmount(event.target.value)} placeholder="0" /></label>
                  <label><span>Max (₹)</span><input type="number" inputMode="decimal" min="0" step="0.01" value={maximumAmount} onChange={(event) => setMaximumAmount(event.target.value)} placeholder="Any" /></label>
                </div>
              </div>

              <div className="hx-panel-actions">
                <button type="button" className="hx-clear" onClick={clearAll} disabled={!hasFilters}>Clear all</button>
                <button type="button" className="hx-done" onClick={() => setPanelOpen(false)}>
                  Show {totalCount} {totalCount === 1 ? 'transaction' : 'transactions'}
                </button>
              </div>
            </div>
          ) : activeFilters.length > 0 && (
            <div className="hx-active" aria-label="Active filters">
              {activeFilters.map((filter) => (
                <button key={filter.key} type="button" className="hx-active-chip" onClick={filter.clear} aria-label={`Remove filter: ${filter.label}`}>
                  {filter.color && <i style={{ backgroundColor: filter.color }} />}
                  {filter.label}
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="hx-body">
          {historyError && <p className="error" role="alert">{historyError}</p>}
          {historyError && history.length === 0 && (
            <button type="button" className="mini ghost" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
          )}
          {loading && history.length === 0 ? (
            <div className="skeleton show sk-md" aria-label="Loading transactions" />
          ) : !loading && history.length === 0 && historyError ? null : !loading && history.length === 0 ? (
            <EmptyState text={hasFilters ? 'No transactions match these filters.' : 'No transactions yet.'} />
          ) : !loading && filteredHistory.length === 0 ? (
            <div className="hx-empty">
              <EmptyState text="No transactions match these filters." />
              <button type="button" className="mini ghost" onClick={clearAll}>Clear filters</button>
            </div>
          ) : (
            <>
              <p className="hx-summary" aria-live="polite">
                Showing <strong>{filteredHistory.length}</strong> of <strong>{totalCount}</strong> {totalCount === 1 ? 'transaction' : 'transactions'}
              </p>
              <div className="hx-groups">
                {historyGroups.map((group) => (
                  <section key={group.date} className="hx-group" aria-label={dayLabel(group.date, today)}>
                    <div className="hx-group-head">
                      <span>{dayLabel(group.date, today)}</span>
                      <span>{fmt(group.total)}</span>
                    </div>
                    <ul className="hx-list">
                      {group.items.map((expense) => {
                        const color = categoryColor(expense.category_id, lookups.categories)
                        const categoryItem = lookups.categories.find((category) => category.id === expense.category_id)
                        const categoryName = categoryItem?.name ?? name(lookups.categories, expense.category_id)
                        const mine = expense.created_by === userId
                        return (
                          <li key={expense.id} className="hx-row">
                            <span className="hx-avatar" style={{ backgroundColor: `${color}26`, color }} aria-hidden="true">{categoryIcon(categoryItem)}</span>
                            <div className="hx-main">
                              <strong>{categoryName}</strong>
                              <small>{name(lookups.banks, expense.bank_id)} · Paid by {name(lookups.members, expense.paid_by)}</small>
                              {expense.note && <div className="hx-note hx-note-rich"><NoteContent value={expense.note} /></div>}
                              {!mine && <small className="hx-by">Added by {name(lookups.members, expense.created_by) === '—' ? 'another member' : name(lookups.members, expense.created_by)}</small>}
                            </div>
                            <div className="hx-side">
                              <span className="hx-amt">{fmt(expense.amount)}</span>
                              {mine && (
                                <div className="hx-actions">
                                  <button type="button" onClick={() => onEdit(expense)} aria-label="Edit expense" title="Edit expense"><EditIcon /></button>
                                  <button type="button" className="danger" disabled={deletingId === expense.id} onClick={() => deleteExpenseRow(expense)} aria-label={deletingId === expense.id ? 'Deleting expense' : 'Delete expense'} title="Delete expense"><TrashIcon /></button>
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
            </>
          )}
          {loading && history.length > 0 && <p className="muted" role="status">Loading transactions…</p>}
          {hasMore && !loading && (
            <button type="button" className="mini ghost" onClick={loadMore}>Load more transactions</button>
          )}
        </div>
      </section>
    </div>
  )
}