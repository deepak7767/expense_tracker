import { useCallback, useEffect, useRef, useState } from 'react'
import AddExpenseSheet from './AddExpenseSheet.jsx'
import GoalsSheet from './GoalsSheet.jsx'
import TaskSheet from './TaskSheet.jsx'
import TasksPanel from './TasksPanel.jsx'
import { createMemberInvite, deleteExpense, getExpenses, getGoals, getLookups, getMemberInvites, removeMemberConnection, revokeMemberInvite } from './db.js'

const fmt = (n) => {
  const value = Number(n)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
}
const localISODate = (date) => {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10)
}
const todayISO = () => localISODate(new Date())
const monthStart = (date) => `${date.slice(0, 7)}-01`
const dateLabel = (date) => {
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

// Validated categorical palette (8 slots, passes lightness/chroma/CVD/contrast checks in light and dark).
// A 9th+ category is never given a new hue: it falls back to a neutral "Other" gray.
const CATEGORY_COLORS = ['#0d9488', '#7c3aed', '#ea580c', '#2563eb', '#db2777', '#65a30d', '#0891b2', '#b45309']
const OTHER_COLOR = '#94a3b8'
const categoryColor = (categoryId, categories) => {
  const index = categories.findIndex((category) => category.id === categoryId)
  return index >= 0 && index < CATEGORY_COLORS.length ? CATEGORY_COLORS[index] : OTHER_COLOR
}
const compactMoney = (n) => {
  const trim = (v) => String(Math.round(v * 10) / 10)
  if (n >= 100000) return `₹${trim(n / 100000)}L`
  if (n >= 1000) return `₹${trim(n / 1000)}k`
  return `₹${Math.round(n)}`
}
const niceMax = (value) => {
  if (!(value > 0)) return 1
  const exp = 10 ** Math.floor(Math.log10(value))
  const f = value / exp
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp
}
const SHADES = ['var(--brand)', 'color-mix(in srgb, var(--brand) 55%, var(--card))', 'color-mix(in srgb, var(--brand) 30%, var(--card))']

function BreakdownRow({ label, amount, share, color }) {
  return (
    <li>
      <div className="category-bar-row static">
        <span className="category-bar-label"><span className="category-name">{label}</span></span>
        <span className="category-bar-track">
          <span className="category-bar-fill" style={{ width: `${Math.max(2, share)}%`, backgroundColor: color }} />
        </span>
        <strong><span>{fmt(amount)}</span><small>{Math.round(share)}%</small></strong>
      </div>
    </li>
  )
}

const polar = (angle, radius) => {
  const rad = (angle - 90) * (Math.PI / 180)
  return [100 + radius * Math.cos(rad), 100 + radius * Math.sin(rad)]
}
const arcPath = (from, to, radius) => {
  const [x1, y1] = polar(from, radius)
  const [x2, y2] = polar(to, radius)
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

function CategoryDonut({ rows, total, centerLabel = 'Total spent', colorFor, selectedId, hoverId, onSelect, onHover }) {
  const RADIUS = 74
  let cursor = 0
  const slices = rows.map((row) => {
    const sweep = total ? (row.total / total) * 360 : 0
    const start = cursor
    cursor += sweep
    return { row, start, sweep }
  })
  const activeId = hoverId || selectedId
  const active = rows.find((row) => row.id === activeId)
  const hasSelection = Boolean(selectedId)
  const centerAmount = fmt(active ? active.total : total)
  const centerSize = centerAmount.length > 11 ? '.85rem' : centerAmount.length > 8 ? '1rem' : '1.25rem'

  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" role="group" aria-label={`Category spending breakdown totaling ${fmt(total)}`}>
        <circle className="donut-track" cx="100" cy="100" r={RADIUS} />
        {slices.map(({ row, start, sweep }) => {
          const color = colorFor(row.id)
          const isSelected = selectedId === row.id
          const isActive = activeId === row.id
          const dimmed = (hasSelection || hoverId) && !isActive
          const pct = Math.round((row.total / total) * 100)
          const props = {
            className: `donut-slice${isSelected ? ' selected' : ''}${isActive ? ' active' : ''}${dimmed ? ' dimmed' : ''}`,
            stroke: color,
            role: 'button',
            tabIndex: 0,
            'aria-pressed': isSelected,
            'aria-label': `${row.name}: ${fmt(row.total)}, ${pct}%`,
            onClick: () => onSelect(row.id),
            onKeyDown: (e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(row.id) }
            },
            onMouseEnter: () => onHover(row.id),
            onMouseLeave: () => onHover(''),
            onFocus: () => onHover(row.id),
            onBlur: () => onHover(''),
          }
          if (sweep >= 359.9) return <circle key={row.id} cx="100" cy="100" r={RADIUS} {...props} />
          const gap = Math.min(2.4, sweep * 0.3)
          return <path key={row.id} d={arcPath(start + gap / 2, start + sweep - gap / 2, RADIUS)} {...props} />
        })}
      </svg>
      <div className="donut-center" aria-live="polite">
        {active ? (
          <>
            <span className="donut-center-label">{active.name}</span>
            <strong style={{ fontSize: centerSize }}>{centerAmount}</strong>
            <small>{Math.round((active.total / total) * 100)}% of spend</small>
          </>
        ) : (
          <>
            <span className="donut-center-label">{centerLabel}</span>
            <strong style={{ fontSize: centerSize }}>{centerAmount}</strong>
            <small>{rows.length} {rows.length === 1 ? 'category' : 'categories'}</small>
          </>
        )}
      </div>
    </div>
  )
}

function periodStart(period, today, customStart) {
  if (period === 'month') return monthStart(today)
  if (period === 'custom') return customStart || today
  const start = new Date(`${today}T00:00:00`)
  start.setDate(start.getDate() - Number(period) + 1)
  return localISODate(start)
}

function EmptyState({ text, onAction }) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M3 10h18M16 15h2" />
      </svg>
      <p className="muted">{text}</p>
      {onAction && <button type="button" className="mini" onClick={onAction}>Add an expense</button>}
    </div>
  )
}

function Progress({ spent, target, label, pace }) {
  const percent = Math.round((spent / target) * 100)
  return (
    <div className="dashboard-goal">
      <div className="dashboard-goal-copy">
        <span>{label}</span>
        <strong className={spent > target ? 'goal-over' : ''}>{fmt(spent)} / {fmt(target)} · {percent}%</strong>
      </div>
      <div className="goal-bar-wrap">
        <div className={`goal-bar${spent > target ? ' over' : percent >= 80 ? ' warn' : ''}`} role="progressbar" aria-valuemin="0" aria-valuemax={target} aria-valuenow={Math.min(spent, target)} aria-label={`${label}: ${fmt(spent)} of ${fmt(target)}`}>
          <span style={{ width: `${Math.min(100, percent)}%` }} />
        </div>
        {pace != null && <span className="goal-pace" style={{ left: `${Math.min(100, pace * 100)}%` }} aria-hidden="true" />}
      </div>
      {pace != null && (
        <span className="goal-pace-note">
          {spent <= target * pace ? 'On pace' : `${fmt(Math.round(spent - target * pace))} above pace`} · {fmt(Math.round(target * pace))} expected by today
        </span>
      )}
    </div>
  )
}

export default function Home({ user, inviteNotice }) {
  const [open, setOpen] = useState(false)
  const [activeView, setActiveView] = useState('expenses')
  const [addChoiceOpen, setAddChoiceOpen] = useState(false)
  const [taskAddOpen, setTaskAddOpen] = useState(false)
  const [tasksReload, setTasksReload] = useState(0)
  const [editingExpense, setEditingExpense] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [goalsOpen, setGoalsOpen] = useState(false)
  const [showCategoryGoals, setShowCategoryGoals] = useState(false)
  const [showMonthlyGoals, setShowMonthlyGoals] = useState(false)
  const [selectedDay, setSelectedDay] = useState(null)
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [inviteToken, setInviteToken] = useState('')
  const [inviteRows, setInviteRows] = useState([])
  const [inviteMessage, setInviteMessage] = useState('')
  const [inviteMaxUses, setInviteMaxUses] = useState('1')
  const [removingMemberId, setRemovingMemberId] = useState('')
  const [confirmRemoveId, setConfirmRemoveId] = useState('')
  const [confirmRevokeToken, setConfirmRevokeToken] = useState('')
  const [showLinks, setShowLinks] = useState(false)
  const [lookups, setLookups] = useState({ categories: [], banks: [], members: [] })
  const [expenses, setExpenses] = useState([])
  const [goals, setGoals] = useState([])
  const [categoryFilter, setCategoryFilter] = useState('')
  const [hoverCategory, setHoverCategory] = useState('')
  const [paidByFilter, setPaidByFilter] = useState([])
  const [period, setPeriod] = useState('month')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(true)
  const chartScrollRef = useRef(null)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setError('')
      const [l, e, g] = await Promise.all([getLookups(), getExpenses(), getGoals()])
      setLookups(l)
      setExpenses(e)
      setGoals(g)
    } catch (e) { setError(e.message || 'Could not load data') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const name = (list, id) => list.find((x) => x.id === id)?.name ?? '—'
  const today = todayISO()
  const loggedDays = new Set(expenses
    .filter((expense) => expense.created_by === user.id && expense.created_at)
    .map((expense) => localISODate(new Date(expense.created_at)))
    .filter((date) => date <= today))
  const streakStart = new Date(`${today}T00:00:00`)
  if (!loggedDays.has(today)) streakStart.setDate(streakStart.getDate() - 1)
  let streakDays = 0
  while (loggedDays.has(localISODate(streakStart))) {
    streakDays += 1
    streakStart.setDate(streakStart.getDate() - 1)
  }
  const startDate = periodStart(period, today, customStart)
  const endDate = period === 'custom' ? (customEnd || today) : today
  const filteredExpenses = expenses.filter((expense) =>
    expense.spent_on >= startDate &&
    expense.spent_on <= endDate &&
    (!categoryFilter || expense.category_id === categoryFilter) &&
    (!paidByFilter.length || paidByFilter.includes(expense.paid_by))
  )
  const periodTotal = filteredExpenses.reduce((total, expense) => total + Number(expense.amount), 0)
  const currentMonthExpenses = expenses.filter((expense) =>
    expense.spent_on >= monthStart(today) && expense.spent_on <= today
  )
  const goalSpent = (goal) => currentMonthExpenses.reduce((total, expense) => {
    if (goal.goal_type === 'category' && expense.category_id !== goal.category_id) return total
    if (goal.visibility === 'personal' && expense.paid_by !== goal.created_by) return total
    return total + Number(expense.amount)
  }, 0)
  const goalLabel = (goal) => `${goal.visibility === 'shared' ? 'Shared' : 'Personal'} · ${name(lookups.members, goal.created_by)}`
  const monthlyGoals = goals.filter((goal) => goal.goal_type === 'monthly')
  const categoryChartExpenses = expenses.filter((expense) =>
    expense.spent_on >= startDate &&
    expense.spent_on <= endDate &&
    (!paidByFilter.length || paidByFilter.includes(expense.paid_by))
  )
  const categoryTotals = new Map()
  for (const expense of categoryChartExpenses) {
    categoryTotals.set(expense.category_id, (categoryTotals.get(expense.category_id) || 0) + Number(expense.amount))
  }
  const categoryRows = lookups.categories
    .map((category) => ({
      ...category,
      total: categoryTotals.get(category.id) || 0,
      goals: goals.filter((goal) => goal.goal_type === 'category' && goal.category_id === category.id),
    }))
    .filter((category) => category.total > 0 || category.goals.length > 0)
    .sort((a, b) => b.total - a.total)
  const categoryGoalRows = categoryRows.filter((category) =>
    category.goals.length > 0 && (!categoryFilter || category.id === categoryFilter)
  )
  const hasCategoryGoals = goals.some((goal) => goal.goal_type === 'category')
  const categoryPieRows = categoryRows.filter((category) => category.total > 0)
  const categoryChartTotal = categoryPieRows.reduce((total, category) => total + category.total, 0)

  const chartDays = []
  for (let date = new Date(`${startDate}T00:00:00`); localISODate(date) <= endDate; date.setDate(date.getDate() + 1)) {
    chartDays.push(localISODate(date))
  }
  const dailyTotals = new Map(chartDays.map((date) => [date, 0]))
  const dailyCategoryTotals = new Map(chartDays.map((date) => [date, new Map()]))
  for (const expense of filteredExpenses) {
    dailyTotals.set(expense.spent_on, (dailyTotals.get(expense.spent_on) || 0) + Number(expense.amount))
    const categoryTotalsForDay = dailyCategoryTotals.get(expense.spent_on)
    if (categoryTotalsForDay) {
      categoryTotalsForDay.set(expense.category_id, (categoryTotalsForDay.get(expense.category_id) || 0) + Number(expense.amount))
    }
  }
  const maxDailyTotal = Math.max(0, ...dailyTotals.values())

  const me = lookups.members.find((member) => member.id === user.id)
  const firstName = me?.name?.split(' ')[0] || user.email?.split('@')[0] || 'there'
  const initials = (value) => (value || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  const addDaysISO = (date, amount) => {
    const d = new Date(`${date}T00:00:00`)
    d.setDate(d.getDate() + amount)
    return localISODate(d)
  }
  let prevStart
  let prevEnd
  if (period === 'month') {
    const prev = new Date(`${monthStart(today)}T00:00:00`)
    prev.setMonth(prev.getMonth() - 1)
    prevStart = localISODate(prev)
    const prevDays = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate()
    prevEnd = `${prevStart.slice(0, 8)}${String(Math.min(Number(today.slice(8, 10)), prevDays)).padStart(2, '0')}`
  } else {
    prevEnd = addDaysISO(startDate, -1)
    prevStart = addDaysISO(prevEnd, -(chartDays.length - 1))
  }
  const prevCategoryTotals = new Map()
  let prevTotal = 0
  for (const expense of expenses) {
    if (expense.spent_on < prevStart || expense.spent_on > prevEnd) continue
    if (categoryFilter && expense.category_id !== categoryFilter) continue
    if (paidByFilter.length && !paidByFilter.includes(expense.paid_by)) continue
    prevTotal += Number(expense.amount)
    prevCategoryTotals.set(expense.category_id, (prevCategoryTotals.get(expense.category_id) || 0) + Number(expense.amount))
  }
  const monthDelta = prevTotal > 0 ? Math.round(((periodTotal - prevTotal) / prevTotal) * 100) : null
  const compareLabel = period === 'month' ? 'vs last month' : 'vs previous period'
  const trendFor = (categoryId, total) => {
    const before = prevCategoryTotals.get(categoryId) || 0
    if (!before) return null
    const pct = Math.round(((total - before) / before) * 100)
    return { dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat', text: `${pct > 0 ? '▲' : pct < 0 ? '▼' : '•'} ${Math.abs(pct)}%` }
  }

  const gridMax = niceMax(maxDailyTotal)
  const dailyAverage = chartDays.length ? periodTotal / chartDays.length : 0
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()
  const paceFraction = Number(today.slice(8, 10)) / daysInMonth

  // Who paid (period + category filters, ignoring the person filter so the split stays meaningful)
  const memberTotals = new Map()
  for (const expense of expenses) {
    if (expense.spent_on < startDate || expense.spent_on > endDate) continue
    if (categoryFilter && expense.category_id !== categoryFilter) continue
    memberTotals.set(expense.paid_by, (memberTotals.get(expense.paid_by) || 0) + Number(expense.amount))
  }
  const paidRows = lookups.members
    .map((member) => ({ id: member.id, name: member.name, total: memberTotals.get(member.id) || 0 }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)
  const paidTotal = paidRows.reduce((sum, row) => sum + row.total, 0)

  // Spending by bank (all filters)
  const bankTotals = new Map()
  for (const expense of filteredExpenses) {
    bankTotals.set(expense.bank_id, (bankTotals.get(expense.bank_id) || 0) + Number(expense.amount))
  }
  const bankSorted = [...bankTotals.entries()].map(([id, total]) => ({ id, name: name(lookups.banks, id), total })).sort((a, b) => b.total - a.total)
  const bankRows = bankSorted.length > 6
    ? [...bankSorted.slice(0, 5), { id: '__others', name: 'Others', total: bankSorted.slice(5).reduce((sum, row) => sum + row.total, 0) }]
    : bankSorted

  // Last six months (category + person filters)
  const monthTotals = new Map()
  for (const expense of expenses) {
    if (categoryFilter && expense.category_id !== categoryFilter) continue
    if (paidByFilter.length && !paidByFilter.includes(expense.paid_by)) continue
    const key = expense.spent_on.slice(0, 7)
    monthTotals.set(key, (monthTotals.get(key) || 0) + Number(expense.amount))
  }
  const trendMonths = []
  const cursor = new Date(`${monthStart(today)}T00:00:00`)
  for (let i = 0; i < 6; i += 1) {
    const key = localISODate(cursor).slice(0, 7)
    trendMonths.unshift({ key, label: new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(cursor), total: monthTotals.get(key) || 0, current: i === 0 })
    cursor.setMonth(cursor.getMonth() - 1)
  }
  const trendMax = Math.max(0, ...trendMonths.map((month) => month.total))
  const showTrend = trendMonths.filter((month) => month.total > 0).length >= 2
  const dayLabel = (date) => {
    if (date === today) return 'Today'
    const yesterday = new Date(`${today}T00:00:00`)
    yesterday.setDate(yesterday.getDate() - 1)
    if (date === localISODate(yesterday)) return 'Yesterday'
    const [year, month, day] = date.split('-').map(Number)
    return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
  }
  const historyGroups = []
  for (const item of [...history].sort((a, b) => b.spent_on.localeCompare(a.spent_on) || String(b.created_at || '').localeCompare(String(a.created_at || '')))) {
    const last = historyGroups[historyGroups.length - 1]
    if (last && last.date === item.spent_on) { last.items.push(item); last.total += Number(item.amount) }
    else historyGroups.push({ date: item.spent_on, items: [item], total: Number(item.amount) })
  }
  const heroGoal = period === 'month' ? monthlyGoals[0] : null
  const showEveryLabel = chartDays.length <= 16
  const showDayLabel = (date, index) => showEveryLabel || date === today || index === 0 || (Number(date.slice(8, 10)) % 5 === 0 && chartDays.length - 1 - index >= 2)
  useEffect(() => {
    const el = chartScrollRef.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [chartDays.length, endDate, filteredExpenses.length])

  function showDailyBreakdown(event, date) {
    if (selectedDay?.date === date) {
      setSelectedDay(null)
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const x = bounds.left + bounds.width / 2
    const y = bounds.top + bounds.height / 2
    const width = Math.min(190, window.innerWidth - 24)
    const rightSpace = window.innerWidth - x - 8
    const leftSpace = x - 8
    let left
    if (rightSpace >= width) left = x + 8
    else if (leftSpace >= width) left = x - width - 8
    else left = Math.max(12, Math.min(x - width / 2, window.innerWidth - width - 12))

    const height = Math.min(220, window.innerHeight - 16)
    const top = Math.max(8, Math.min(y - height / 2, window.innerHeight - height - 8))
    setSelectedDay({ date, left, top, width })
  }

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
    setConfirmRemoveId('')
    setConfirmRevokeToken('')
    setShowLinks(false)
    setInviteLoading(true)
    setInviteRows([])
    setInviteToken('')
    setInviteLink('')
    setInviteMessage('')
    try {
      let invites = await getMemberInvites(user.id)
      if (invites.length === 0) {
        const token = await createMemberInvite(user.id, 1)
        invites = await getMemberInvites(user.id)
        setInviteToken(token)
      } else {
        setInviteToken(invites[0].token)
      }
      setInviteRows(invites)
      const selectedToken = invites[0]?.token
      const selected = invites.find((invite) => invite.token === selectedToken)
      if (selected) {
        setInviteToken(selected.token)
        const inviteUrl = new URL('./index.html', window.location.href)
        inviteUrl.searchParams.set('invite', selected.token)
        setInviteLink(inviteUrl.href)
      } else {
        setInviteToken('')
        setInviteLink('')
      }
    } catch (e) {
      setInviteMessage(e.message || 'Could not create invite')
    } finally {
      setInviteLoading(false)
    }
  }

  async function createInvite() {
    setInviteLoading(true)
    setInviteMessage('')
    try {
      const maxUses = inviteMaxUses === 'unlimited' ? null : Number(inviteMaxUses)
      const token = await createMemberInvite(user.id, maxUses)
      const invites = await getMemberInvites(user.id)
      setInviteRows(invites)
      setInviteToken(token)
      const inviteUrl = new URL('./index.html', window.location.href)
      inviteUrl.searchParams.set('invite', token)
      setInviteLink(inviteUrl.href)
    } catch (e) {
      setInviteMessage(e.message || 'Could not create invite')
    } finally {
      setInviteLoading(false)
    }
  }

  function selectInvite(token) {
    setInviteToken(token)
    const inviteUrl = new URL('./index.html', window.location.href)
    inviteUrl.searchParams.set('invite', token)
    setInviteLink(inviteUrl.href)
  }

  async function revokeInvite(token) {
    setConfirmRevokeToken('')
    setInviteLoading(true)
    setInviteMessage('')
    try {
      await revokeMemberInvite(token)
      const invites = await getMemberInvites(user.id)
      setInviteRows(invites)
      if (inviteToken === token) {
        const nextToken = invites[0]?.token ?? ''
        setInviteToken(nextToken)
        if (nextToken) selectInvite(nextToken)
        else setInviteLink('')
      }
      setInviteMessage('Invite revoked')
    } catch (e) {
      setInviteMessage(e.message || 'Could not revoke invite')
    } finally {
      setInviteLoading(false)
    }
  }

  async function removeMember(member) {
    setConfirmRemoveId('')
    setRemovingMemberId(member.id)
    setInviteMessage('')
    try {
      await removeMemberConnection(member.id)
      setLookups((current) => ({
        ...current,
        members: current.members.filter((person) => person.id !== member.id),
      }))
      const keepOwnExpense = (expense) =>
        expense.created_by === user.id ||
        expense.paid_by === user.id ||
        (expense.created_by !== member.id && expense.paid_by !== member.id)
      setExpenses((current) => current.filter(keepOwnExpense))
      setHistory((current) => current.filter(keepOwnExpense))
      setGoals((current) => current.filter((goal) => goal.created_by !== member.id))
      setPaidByFilter((current) => current.filter((id) => id !== member.id))
      await refresh()
      setTasksReload((current) => current + 1)
      setInviteMessage(`Sharing stopped with ${member.name}. Existing expenses were not deleted.`)
    } catch (e) {
      setInviteMessage(e.message || 'Could not remove member')
    } finally {
      setRemovingMemberId('')
    }
  }

  async function shareInvite() {
    try {
      await navigator.share({
        title: 'Join my shared expenses and tasks',
        text: 'Create an account to track shared expenses and tasks with me.',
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
        <div className="topbar-title">
          <span className="eyebrow">Spendly</span>
          <h1>Hi, {firstName}</h1>
        </div>
        <div className="top-actions">
          <button className="invite-btn" aria-label="People and invites" onClick={showInvite}>
            <span aria-hidden="true">+</span>
            <svg className="invite-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="10" cy="7" r="4" />
              <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </button>
          <span className="streak-indicator" aria-label={`${streakDays} day expense logging streak`}>
            <svg className={`streak-icon${streakDays > 0 ? ' lit' : ''}`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12.5 2s5.5 4.6 5.5 10.2A6 6 0 0 1 12 18a6 6 0 0 1-6-5.8c0-2.2 1.1-3.8 1.1-3.8s1.3 1.7 2.6 1.9C9.4 6.8 12.5 2 12.5 2Z" />
            </svg>
            {streakDays}
          </span>
        </div>
      </header>

      <main className="content">
        <div className="bottom-actions">
          <button type="button" className={`bottom-nav-button${activeView === 'expenses' ? ' active' : ''}`} aria-current={activeView === 'expenses' ? 'page' : undefined} onClick={() => setActiveView('expenses')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 10h18M16 15h2" />
            </svg>
            <span>Expenses</span>
          </button>
          <button type="button" className="add-btn" aria-label="Add" title="Add expense or task" onClick={() => setAddChoiceOpen(true)}>
            <span className="plus" aria-hidden="true">+</span>
          </button>
          <button type="button" className={`bottom-nav-button${activeView === 'reminders' ? ' active' : ''}`} aria-current={activeView === 'reminders' ? 'page' : undefined} onClick={() => setActiveView('reminders')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4" y="5" width="16" height="16" rx="2" />
              <path d="M8 3v4M16 3v4M8 11h8M8 15h5" />
            </svg>
            <span>Tasks</span>
          </button>
        </div>

        {activeView === 'expenses' && inviteNotice && <p className={inviteNotice.startsWith('Invite accepted') ? 'invite-message' : 'error'} role="status">{inviteNotice}</p>}
        {activeView === 'expenses' && error && <p className="error">{error}</p>}

        <section className={`dashboard${loading ? ' is-loading' : ''}`} hidden={activeView !== 'expenses'}>
          <section className="card overview-card">
            <div className="overview-head">
              <div className="overview-title">
                <h2 className="overview-heading">{period === 'month' ? 'This month' : `${dateLabel(startDate)} – ${dateLabel(endDate)}`}</h2>
                <div className="hero-meta">
                  {monthDelta !== null && (
                    <span className={`delta ${monthDelta > 0 ? 'up' : 'down'}`}>
                      {monthDelta > 0 ? '▲' : monthDelta < 0 ? '▼' : '•'} {Math.abs(monthDelta)}% {compareLabel}
                    </span>
                  )}
                  <span className="muted">{filteredExpenses.length} {filteredExpenses.length === 1 ? 'transaction' : 'transactions'}</span>
                </div>
              </div>
              <div className="overview-actions">
                <button className="history-btn" onClick={() => setGoalsOpen(true)} aria-label="Goals" title="Goals">
                  <svg className="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="8.5" />
                    <circle cx="12" cy="12" r="4.5" />
                    <circle cx="12" cy="12" r="1" />
                  </svg>
                  <span>Goals</span>
                </button>
                <button className="history-btn" onClick={showHistory} aria-label="History" title="History">
                  <svg className="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  <span>History</span>
                </button>
              </div>
            </div>

            <div className="dashboard-filters" aria-label="Filter dashboard expenses">
            <div className="field date-range-filter">
              <div className="date-range-buttons" role="group" aria-label="Date range">
                <button
                  type="button"
                  className={`date-range-button${period === 'month' ? ' selected' : ''}`}
                  aria-pressed={period === 'month'}
                  onClick={() => setPeriod('month')}
                >
                  This month
                </button>
                <button
                  type="button"
                  className={`date-range-button${period === 'custom' ? ' selected' : ''}`}
                  aria-pressed={period === 'custom'}
                  onClick={() => {
                    setCustomStart((start) => start || todayISO())
                    setCustomEnd((end) => end || todayISO())
                    setPeriod('custom')
                  }}
                >
                  Custom range
                </button>
              </div>
            </div>
            {period === 'custom' && (
              <div className="custom-date-range">
                <label className="field">
                  <span>From</span>
                  <input
                    type="date"
                    value={customStart}
                    max={customEnd || todayISO()}
                    onChange={(e) => {
                      const start = e.target.value
                      setCustomStart(start)
                      if (customEnd && start > customEnd) setCustomEnd(start)
                    }}
                  />
                </label>
                <label className="field">
                  <span>To</span>
                  <input
                    type="date"
                    value={customEnd}
                    min={customStart}
                    max={todayISO()}
                    onChange={(e) => setCustomEnd(e.target.value)}
                  />
                </label>
              </div>
            )}
            <div className="field paid-by-filter">
              <div className="chips" role="group" aria-label="Filter by person">
                <button
                  type="button"
                  className={`chip${paidByFilter.length === 0 ? ' on' : ''}`}
                  aria-pressed={paidByFilter.length === 0}
                  onClick={() => setPaidByFilter([])}
                >
                  All
                </button>
                {lookups.members.map((member) => (
                  <button
                    type="button"
                    key={member.id}
                    className={`chip${paidByFilter.includes(member.id) ? ' on' : ''}`}
                    aria-pressed={paidByFilter.includes(member.id)}
                    onClick={() => setPaidByFilter((current) =>
                      current.includes(member.id)
                        ? current.filter((id) => id !== member.id)
                        : [...current, member.id]
                    )}
                  >
                    <span className="avatar" aria-hidden="true">{initials(member.name)}</span>
                    {member.name}
                  </button>
                ))}
              </div>
            </div>
            </div>

            <div className="overview-section-head">
              <h3>{showCategoryGoals ? 'Goal progress' : 'By category'}</h3>
              {hasCategoryGoals && (
                <div className="date-range-buttons compact" role="group" aria-label="Category view">
                  <button type="button" className={`date-range-button${!showCategoryGoals ? ' selected' : ''}`} aria-pressed={!showCategoryGoals} onClick={() => setShowCategoryGoals(false)}>Spending</button>
                  <button type="button" className={`date-range-button${showCategoryGoals ? ' selected' : ''}`} aria-pressed={showCategoryGoals} onClick={() => setShowCategoryGoals(true)}>Progress</button>
                </div>
              )}
            </div>
            <div key={showCategoryGoals ? 'category-goals' : 'category-expenses'} className="dashboard-view-content">
              {showCategoryGoals ? (
                categoryGoalRows.length === 0 ? (
                  <p className="muted">No category goals for this selection.</p>
                ) : (
                  <ul className="category-chart category-goal-chart">
                    {categoryGoalRows.map((category) => (
                      <li key={category.id}>
                        <strong className="category-goal-name">{category.name}</strong>
                        {category.goals.map((goal) => (
                          <Progress
                            key={goal.id}
                            spent={goalSpent(goal)}
                            target={Number(goal.amount)}
                            label={goalLabel(goal)}
                          />
                        ))}
                      </li>
                    ))}
                  </ul>
                )
              ) : categoryPieRows.length === 0 ? (
                <EmptyState text="No expenses for this selection yet." onAction={() => setOpen(true)} />
              ) : (
                <div className="category-pie-layout">
                  <CategoryDonut
                    rows={categoryPieRows}
                    total={categoryChartTotal}
                    centerLabel={period === 'month' ? 'Spent this month' : 'Spent'}
                    colorFor={(id) => categoryColor(id, lookups.categories)}
                    selectedId={categoryFilter}
                    hoverId={hoverCategory}
                    onSelect={(id) => setCategoryFilter(categoryFilter === id ? '' : id)}
                    onHover={setHoverCategory}
                  />
                  <ul className="category-pie-legend" aria-label="Spending by category">
                    {categoryPieRows.map((category) => {
                      const percentage = categoryChartTotal
                        ? Math.round((category.total / categoryChartTotal) * 100)
                        : 0
                      const trend = trendFor(category.id, category.total)
                      return (
                        <li key={category.id}>
                          <button
                            type="button"
                            className={`category-pie-legend-button${categoryFilter === category.id ? ' selected' : ''}`}
                            onClick={() => setCategoryFilter(categoryFilter === category.id ? '' : category.id)}
                            onMouseEnter={() => setHoverCategory(category.id)}
                            onMouseLeave={() => setHoverCategory('')}
                            aria-pressed={categoryFilter === category.id}
                          >
                            <span className="category-pie-legend-name">
                              <i className="cat-dot" style={{ backgroundColor: categoryColor(category.id, lookups.categories) }} />
                              <span>{category.name}</span>
                              {trend && <small className={`trend ${trend.dir}`}>{trend.text}</small>}
                            </span>
                            <span className="category-pie-legend-value">
                              <strong>{fmt(category.total)}</strong>
                              <small>{percentage}%</small>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
            {!showCategoryGoals && categoryPieRows.length > 0 && <p className="muted overview-hint">Tap a slice or a category to filter the dashboard.</p>}

            {heroGoal && (
              <div className="overview-goal">
                <Progress spent={goalSpent(heroGoal)} target={Number(heroGoal.amount)} label={`Monthly goal · ${goalLabel(heroGoal)}`} pace={paceFraction} />
              </div>
            )}
          </section>
          <div className="skeleton sk-lg" aria-hidden="true" />
          <div className="skeleton sk-md" aria-hidden="true" />

          <section className="card dashboard-card">
            <div className="dashboard-card-heading dashboard-view-heading">
              <div>
                <h2>{showMonthlyGoals ? 'Monthly goals' : 'Monthly expenses'}</h2>
                <p className="muted">
                  {showMonthlyGoals
                    ? 'Month-to-date spending against your limits'
                    : `${fmt(periodTotal)} over ${chartDays.length} ${chartDays.length === 1 ? 'day' : 'days'} · ${categoryFilter ? name(lookups.categories, categoryFilter) : 'all categories'}`}
                </p>
              </div>
              {monthlyGoals.length > 0 && (
                <button
                  type="button"
                  className="dashboard-view-toggle"
                  onClick={() => {
                    setShowMonthlyGoals((show) => !show)
                    setSelectedDay(null)
                  }}
                  aria-pressed={showMonthlyGoals}
                >
                  {showMonthlyGoals ? 'Expenses' : 'Goals'}
                </button>
              )}
            </div>
            <div key={showMonthlyGoals ? 'monthly-goals' : 'monthly-expenses'} className="dashboard-view-content">
              {showMonthlyGoals ? (
                <div className="dashboard-goals">
                  {monthlyGoals.map((goal) => (
                    <Progress
                      key={goal.id}
                      spent={goalSpent(goal)}
                      target={Number(goal.amount)}
                      label={`Monthly goal · ${goalLabel(goal)}`}
                    />
                  ))}
                </div>
              ) : filteredExpenses.length === 0 ? (
                <EmptyState text="No expenses for this selection yet." onAction={() => setOpen(true)} />
              ) : (
                <>
                  <div className="daily-chart-scroll" ref={chartScrollRef} role="region" aria-label="Daily expense chart" tabIndex="0" onScroll={() => setSelectedDay(null)}>
                    <div className="daily-chart" style={{ minWidth: `${chartDays.length * 10}px` }}>
                      {[0.5, 1].map((fraction) => (
                        <div className="daily-grid" key={fraction} style={{ bottom: `${17 + fraction * 126}px` }} aria-hidden="true">
                          <span>{compactMoney(gridMax * fraction)}</span>
                        </div>
                      ))}
                      {chartDays.length >= 3 && dailyAverage > 0 && (
                        <div className={`daily-avg${Math.abs(dailyAverage / gridMax - 0.5) < 0.12 || Math.abs(dailyAverage / gridMax - 1) < 0.12 ? ' right' : ''}`} style={{ bottom: `${17 + Math.min(1, dailyAverage / gridMax) * 126}px` }} aria-hidden="true">
                          <span>avg {compactMoney(dailyAverage)}</span>
                        </div>
                      )}
                      {chartDays.map((date, index) => {
                        const total = dailyTotals.get(date) || 0
                        const height = maxDailyTotal ? Math.max(total ? 5 : 2, (total / gridMax) * 126) : 2
                        const categoryTotalsForDay = dailyCategoryTotals.get(date) || new Map()
                        const selected = selectedDay?.date === date
                        return (
                          <button
                            type="button"
                            className={`daily-column${selected ? ' selected' : ''}`}
                            key={date}
                            aria-label={`${dateLabel(date)}, ${fmt(total)} total. Click to view category breakdown`}
                            aria-pressed={selected}
                            aria-controls={selected ? 'daily-day-popover' : undefined}
                            onClick={(event) => showDailyBreakdown(event, date)}
                          >
                            <span className="daily-value">{total > 0 ? fmt(total) : ''}</span>
                            <span className="daily-bar-track">
                              <span className={`daily-bar${total ? '' : ' empty'}`} style={{ height: `${height}px` }}>
                                {[...categoryTotalsForDay.entries()].map(([categoryId, amount]) => (
                                  <span
                                    key={categoryId}
                                    className="daily-bar-segment"
                                    style={{
                                      height: `${total ? (amount / total) * height : 0}px`,
                                      backgroundColor: categoryColor(categoryId, lookups.categories),
                                    }}
                                    title={`${name(lookups.categories, categoryId)}: ${fmt(amount)}`}
                                  />
                                ))}
                              </span>
                            </span>
                            <span className={`daily-label${date === today ? ' today' : ''}`}>{showDayLabel(date, index) ? date.slice(8, 10) : ''}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  {selectedDay && (() => {
                    const breakdown = [...(dailyCategoryTotals.get(selectedDay.date) || new Map()).entries()]
                      .sort((a, b) => b[1] - a[1])
                    return (
                      <div
                        className="daily-day-popover"
                        id="daily-day-popover"
                        role="dialog"
                        aria-label={`Category breakdown for ${dateLabel(selectedDay.date)}`}
                        style={{ left: `${selectedDay.left}px`, top: `${selectedDay.top}px`, width: `${selectedDay.width}px` }}
                      >
                        <div className="daily-day-popover-heading">
                          <strong>{dateLabel(selectedDay.date)}</strong>
                          <button type="button" className="daily-day-popover-close" onClick={() => setSelectedDay(null)} aria-label="Close breakdown">×</button>
                        </div>
                        <strong className="daily-day-total">{fmt(dailyTotals.get(selectedDay.date) || 0)} total</strong>
                        {breakdown.length ? (
                          <ul>
                            {breakdown.map(([categoryId, amount]) => (
                              <li key={categoryId}>
                                <i style={{ backgroundColor: categoryColor(categoryId, lookups.categories) }} />
                                <span>{name(lookups.categories, categoryId)}</span>
                                <strong>{fmt(amount)}</strong>
                              </li>
                            ))}
                          </ul>
                        ) : <p className="muted">No spending recorded.</p>}
                      </div>
                    )
                  })()}
                  {categoryFilter ? (
                    <div className="daily-chart-legend">
                      <span><i style={{ backgroundColor: categoryColor(categoryFilter, lookups.categories) }} />{name(lookups.categories, categoryFilter)}</span>
                    </div>
                  ) : (
                    <div className="daily-chart-legend" aria-label="Chart category colors">
                      {lookups.categories
                        .filter((category) => [...dailyCategoryTotals.values()].some((totals) => totals.has(category.id)))
                        .map((category) => (
                          <span key={category.id}>
                            <i style={{ backgroundColor: categoryColor(category.id, lookups.categories) }} />
                            {category.name}
                          </span>
                        ))}
                    </div>
                  )}
                  <div className="daily-chart-caption">
                    <span>{dateLabel(startDate)}</span>
                    <span>{dateLabel(today)}</span>
                  </div>
                </>
              )}
            </div>
          </section>

          {paidRows.length > 0 && lookups.members.length > 1 && (
            <section className="card dashboard-card">
              <div className="dashboard-card-heading">
                <h2>Who paid</h2>
                <p className="muted">{paidRows[0].name} paid {Math.round((paidRows[0].total / paidTotal) * 100)}% of {fmt(paidTotal)}</p>
              </div>
              <div className="split-bar" role="img" aria-label={`Who paid: ${paidRows.map((row) => `${row.name} ${fmt(row.total)}`).join(', ')}`}>
                {paidRows.map((row, index) => (
                  <span key={row.id} style={{ flex: `${row.total} 1 0`, backgroundColor: SHADES[index % SHADES.length] }} />
                ))}
              </div>
              <ul className="split-legend">
                {paidRows.map((row, index) => (
                  <li key={row.id}>
                    <i style={{ backgroundColor: SHADES[index % SHADES.length] }} />
                    <span>{row.name}</span>
                    <strong>{fmt(row.total)}</strong>
                    <small>{Math.round((row.total / paidTotal) * 100)}%</small>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {bankRows.length > 1 && (
            <section className="card dashboard-card">
              <div className="dashboard-card-heading">
                <h2>Spending by bank</h2>
                <p className="muted">Where the money left from</p>
              </div>
              <ul className="category-chart">
                {bankRows.map((row) => (
                  <BreakdownRow key={row.id} label={row.name} amount={row.total} share={periodTotal ? (row.total / periodTotal) * 100 : 0} color="var(--brand)" />
                ))}
              </ul>
            </section>
          )}

          {showTrend && (
            <section className="card dashboard-card">
              <div className="dashboard-card-heading">
                <h2>Last 6 months</h2>
                <p className="muted">Monthly totals · this month is month-to-date</p>
              </div>
              <div className="trend-chart" role="group" aria-label="Monthly totals">
                {trendMonths.map((month) => (
                  <div className="trend-col" key={month.key} title={`${month.label}: ${fmt(month.total)}`} aria-label={`${month.label}: ${fmt(month.total)}`}>
                    <span className="trend-value">{month.current || month.total === trendMax ? compactMoney(month.total) : ''}</span>
                    <span className="trend-track">
                      <span className={`trend-bar${month.current ? ' current' : ''}`} style={{ height: `${trendMax ? Math.max(month.total ? 4 : 2, (month.total / trendMax) * 100) : 2}%` }} />
                    </span>
                    <span className={`trend-label${month.current ? ' current' : ''}`}>{month.label}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </section>
        {activeView === 'reminders' && <TasksPanel user={user} members={lookups.members} reloadToken={tasksReload} onAdd={() => setTaskAddOpen(true)} />}
      </main>

      {addChoiceOpen && (
        <div className="backdrop" onClick={() => setAddChoiceOpen(false)}>
          <section className="sheet add-choice" role="dialog" aria-modal="true" aria-labelledby="add-choice-title" onClick={(event) => event.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="add-choice-title">What would you like to add?</h2>
              <button type="button" className="x" onClick={() => setAddChoiceOpen(false)} aria-label="Close">×</button>
            </div>
            <button type="button" className="add-choice-option" onClick={() => { setAddChoiceOpen(false); setActiveView('expenses'); setOpen(true) }}>
              <span className="add-choice-icon" aria-hidden="true">₹</span>
              <span><strong>Add expense</strong><small>Record a payment</small></span>
              <span aria-hidden="true">›</span>
            </button>
            <button type="button" className="add-choice-option" onClick={() => { setAddChoiceOpen(false); setActiveView('reminders'); setTaskAddOpen(true) }}>
              <span className="add-choice-icon" aria-hidden="true">✓</span>
              <span><strong>Add task</strong><small>Create or assign a task</small></span>
              <span aria-hidden="true">›</span>
            </button>
          </section>
        </div>
      )}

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
      {taskAddOpen && (
        <TaskSheet
          user={user}
          members={lookups.members}
          onClose={() => setTaskAddOpen(false)}
          onSaved={() => {
            setTaskAddOpen(false)
            setTasksReload((current) => current + 1)
            setToast('Task added')
            setTimeout(() => setToast(''), 2200)
          }}
        />
      )}
      {goalsOpen && <GoalsSheet user={user} lookups={lookups} onClose={() => { setGoalsOpen(false); refresh() }} />}
      {historyOpen && (
        <div className="backdrop" onClick={() => setHistoryOpen(false)}>
          <section className="history-dialog" role="dialog" aria-modal="true" aria-labelledby="history-title" onClick={(e) => e.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="history-title">Transaction history</h2>
              <button type="button" className="x" onClick={() => setHistoryOpen(false)} aria-label="Close">×</button>
            </div>
            {historyError && <p className="error">{historyError}</p>}
            {historyLoading ? (
              <div className="skeleton show sk-md" aria-label="Loading transactions" />
            ) : history.length === 0 ? (
              <EmptyState text="No transactions yet." />
            ) : (
              <div className="history-groups">
                {historyGroups.map((group) => (
                  <section key={group.date} className="history-group" aria-label={dayLabel(group.date)}>
                    <div className="history-group-head">
                      <span>{dayLabel(group.date)}</span>
                      <span>{fmt(group.total)}</span>
                    </div>
                    <ul className="history-list">
                      {group.items.map((e) => {
                        const color = categoryColor(e.category_id, lookups.categories)
                        const categoryName = name(lookups.categories, e.category_id)
                        return (
                          <li key={e.id} className="history-item">
                            <span className="history-badge" style={{ backgroundColor: `${color}26`, color }} aria-hidden="true">{categoryName.slice(0, 1).toUpperCase()}</span>
                            <div className="history-details">
                              <strong>{categoryName}</strong>
                              <small>{name(lookups.banks, e.bank_id)} · Paid by {name(lookups.members, e.paid_by)}</small>
                              {e.note && <small>{e.note}</small>}
                              {e.created_by !== user.id && <small>Added by another member</small>}
                            </div>
                            <div className="history-right">
                              <span className="amt">{fmt(e.amount)}</span>
                              {e.created_by === user.id && (
                                <div className="history-actions">
                                  <button type="button" className="icon-action" onClick={() => setEditingExpense(e)} aria-label="Edit expense" title="Edit expense">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="m16 4 4 4" />
                                      <path d="M4 20l4.25-.85L19 8.4a2.12 2.12 0 0 0-3-3L5.25 16.15 4 20Z" />
                                    </svg>
                                  </button>
                                  <button type="button" className="icon-action danger" disabled={deletingId === e.id} onClick={() => removeExpense(e)} aria-label={deletingId === e.id ? 'Deleting expense' : 'Delete expense'} title="Delete expense">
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
      )}
      {inviteOpen && (
        <div className="backdrop" onClick={() => setInviteOpen(false)}>
          <section className="invite-dialog" role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={(e) => e.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="invite-title">People</h2>
              <button type="button" className="x" onClick={() => setInviteOpen(false)} aria-label="Close">×</button>
            </div>

            {inviteMessage && <p className="invite-message" role="status">{inviteMessage}</p>}

            <section className="people-section" aria-labelledby="connected-members-title">
              <h3 id="connected-members-title">Sharing with</h3>
              {lookups.members.filter((member) => member.id !== user.id).length === 0 ? (
                <p className="muted people-empty">Not sharing with anyone yet. Invite someone below to track expenses and tasks together.</p>
              ) : (
                <ul className="people-list">
                  {lookups.members.filter((member) => member.id !== user.id).map((member) => (
                    <li className="person-row" key={member.id}>
                      <div className="person-main">
                        <span className="avatar person-avatar" aria-hidden="true">{initials(member.name)}</span>
                        <div className="person-text">
                          <strong>{member.name}</strong>
                          <small>Sees shared expenses and tasks</small>
                        </div>
                        {confirmRemoveId !== member.id && (
                          <button
                            type="button"
                            className="text-danger"
                            disabled={inviteLoading || Boolean(removingMemberId)}
                            onClick={() => setConfirmRemoveId(member.id)}
                          >
                            {removingMemberId === member.id ? 'Removing…' : 'Remove'}
                          </button>
                        )}
                      </div>
                      {confirmRemoveId === member.id && (
                        <div className="confirm-box" role="alertdialog" aria-label={`Stop sharing with ${member.name}`}>
                          <p>Stop sharing with {member.name}? You won’t see each other’s shared expenses or tasks, or add expenses for one another. Existing expenses and tasks are kept.</p>
                          <div className="invite-actions">
                            <button type="button" className="mini ghost" onClick={() => setConfirmRemoveId('')}>Cancel</button>
                            <button type="button" className="mini danger-btn" disabled={Boolean(removingMemberId)} onClick={() => removeMember(member)}>Stop sharing</button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="people-section" aria-labelledby="invite-someone-title">
              <h3 id="invite-someone-title">Invite someone</h3>
              <p className="muted">Choose how many people a new link can connect. Each person who accepts can see your shared expenses and tasks, and you can add expenses for one another.</p>
              <div className="link-box">
                <input aria-label="Signup invite link" value={inviteLoading ? 'Creating invite…' : inviteLink} readOnly onFocus={(e) => e.target.select()} />
                <button type="button" className="copy-btn" aria-label="Copy invite link" disabled={!inviteLink || Boolean(removingMemberId)} onClick={copyInvite}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="11" height="11" rx="2.5" />
                    <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
                  </svg>
                </button>
              </div>
              <div className="invite-actions">
                {typeof navigator.share === 'function' && <button type="button" className="mini" disabled={!inviteLink || Boolean(removingMemberId)} onClick={shareInvite}>Share invite</button>}
                <button type="button" className={`mini${typeof navigator.share === 'function' ? ' ghost' : ''}`} disabled={!inviteLink || Boolean(removingMemberId)} onClick={copyInvite}>Copy link</button>
              </div>
              <div className="invite-capacity">
                <label htmlFor="invite-max-uses">People who can join with a new link</label>
                <select
                  id="invite-max-uses"
                  value={inviteMaxUses}
                  onChange={(e) => setInviteMaxUses(e.target.value)}
                  disabled={inviteLoading || Boolean(removingMemberId)}
                >
                  <option value="1">1 person</option>
                  <option value="3">3 people</option>
                  <option value="5">5 people</option>
                  <option value="10">10 people</option>
                  <option value="unlimited">Unlimited</option>
                </select>
                <button type="button" className="mini ghost" disabled={inviteLoading || Boolean(removingMemberId)} onClick={createInvite}>Create invite link</button>
              </div>

              <button type="button" className="links-toggle" aria-expanded={showLinks} onClick={() => setShowLinks((value) => !value)}>
                <span>Active links ({inviteRows.length})</span>
                <svg className={showLinks ? 'open' : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              {showLinks && (
                <div className="links-panel">
                  {inviteRows.length > 0 && (
                    <ul className="people-list" aria-label="Active invite links">
                      {inviteRows.map((invite) => (
                        <li className="link-row" key={invite.token}>
                          <div className="link-row-main">
                            <div className="person-text">
                              <strong>{invite.token === inviteToken ? 'Link in use' : 'Invite link'}</strong>
                              <small>
                                {invite.max_uses === null
                                  ? `${invite.accepted_count} joined · no limit`
                                  : `${invite.accepted_count}/${invite.max_uses} joined · ${invite.max_uses - invite.accepted_count} left`}
                                {' · '}Expires {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(invite.expires_at))}
                              </small>
                            </div>
                            {confirmRevokeToken !== invite.token && (
                              <div className="link-row-actions">
                                {invite.token !== inviteToken && (
                                  <button type="button" className="text-link" disabled={inviteLoading || Boolean(removingMemberId)} onClick={() => selectInvite(invite.token)}>Use</button>
                                )}
                                <button type="button" className="text-danger" disabled={inviteLoading || Boolean(removingMemberId)} onClick={() => setConfirmRevokeToken(invite.token)}>Revoke</button>
                              </div>
                            )}
                          </div>
                          {confirmRevokeToken === invite.token && (
                            <div className="confirm-box" role="alertdialog" aria-label="Revoke invite link">
                              <p>Revoke this link? No one else will be able to join, but existing connections will remain.</p>
                              <div className="invite-actions">
                                <button type="button" className="mini ghost" onClick={() => setConfirmRevokeToken('')}>Cancel</button>
                                <button type="button" className="mini danger-btn" disabled={inviteLoading} onClick={() => revokeInvite(invite.token)}>Revoke link</button>
                              </div>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <p className="invite-warning">Links expire after 7 days. Active links can be revoked at any time; existing connections remain. You can create up to 5 links per 24 hours. Sign-ups must be enabled for new members.</p>
            </section>
          </section>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}