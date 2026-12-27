import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import AddExpense from '../expenses/AddExpense.jsx'
import DailyChart from '../expenses/DailyChart.jsx'
import GoalsSheet from '../expenses/GoalsSheet.jsx'
import History from '../expenses/History.jsx'
import LongPressButton from '../shared/LongPressButton.jsx'
import Toast from '../shared/Toast.jsx'
import DayEndReminder from './DayEndReminder.jsx'
import Notifications from '../notifications/Notifications.jsx'
import Overview from '../expenses/Overview.jsx'
import Settings from '../settings/Settings.jsx'
import TaskSheet from '../tasks/TaskSheet.jsx'
import TasksPanel from '../tasks/TasksPanel.jsx'
const Habits = lazy(() => import('../habits/Habits.jsx'))
import { addExpense, createMemberInvite, deleteExpense, getDashboardExpenseSummary, getExpenseLoggingStreak, getGoals, getLookups, getLookupUsage, getMemberInvites, removeMemberConnection, revokeMemberInvite, updateExpense } from '../shared/db.js'
import { BreakdownRow, EmptyState, fmt, Progress, compactMoney } from '../shared/dashboardUtils.jsx'

const localISODate = (date) => {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10)
}
const todayISO = () => localISODate(new Date())
const monthStart = (date) => `${date.slice(0, 7)}-01`
const addDaysISO = (date, amount) => {
  const shifted = new Date(`${date}T00:00:00`)
  shifted.setDate(shifted.getDate() + amount)
  return localISODate(shifted)
}
const MIN_PERCENT_COMPARISON_BASELINE = 1000
const MAX_PERCENT_COMPARISON = 999
const dateLabel = (date) => {
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

const SHADES = ['var(--brand)', 'color-mix(in srgb, var(--brand) 55%, var(--card))', 'color-mix(in srgb, var(--brand) 30%, var(--card))']

function periodStart(period, today, customStart) {
  if (period === 'month') return monthStart(today)
  if (period === 'custom') return customStart || today
  const start = new Date(`${today}T00:00:00`)
  start.setDate(start.getDate() - Number(period) + 1)
  return localISODate(start)
}

function dashboardFetchStart(period, startDate, endDate, today) {
  let previousStart
  if (period === 'month') {
    const previousMonth = new Date(`${monthStart(today)}T00:00:00`)
    previousMonth.setMonth(previousMonth.getMonth() - 1)
    previousStart = localISODate(previousMonth)
  } else {
    const periodLength = Math.floor(
      (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000,
    ) + 1
    previousStart = addDaysISO(startDate, -periodLength)
  }

  const trendStart = new Date(`${monthStart(today)}T00:00:00`)
  trendStart.setMonth(trendStart.getMonth() - 5)
  return [startDate, previousStart, localISODate(trendStart), monthStart(today)].sort()[0]
}

export default function Home({ user, inviteNotice, habitNotice = '', onSignOut }) {
  const [open, setOpen] = useState(false)
  const [activeView, setActiveView] = useState(habitNotice ? 'habits' : 'expenses')
  const [habitAddToken, setHabitAddToken] = useState(0)
  const [addChoiceOpen, setAddChoiceOpen] = useState(false)
  const [taskAddOpen, setTaskAddOpen] = useState(false)
  const [tasksReload, setTasksReload] = useState(0)
  const [editingExpense, setEditingExpense] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyDate, setHistoryDate] = useState('')
  const [historyCategoryId, setHistoryCategoryId] = useState('')
  const [historyPaidById, setHistoryPaidById] = useState('')
  const [categoryActionId, setCategoryActionId] = useState('')
  const [categoryEditId, setCategoryEditId] = useState('')
  const [categoryGoalId, setCategoryGoalId] = useState('')
  const [goalsOpen, setGoalsOpen] = useState(false)
  const [showCategoryGoals, setShowCategoryGoals] = useState(false)
  const [showMonthlyGoals, setShowMonthlyGoals] = useState(false)
  const [historyReload, setHistoryReload] = useState(0)
  const [deletingId, setDeletingId] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [inviteToken, setInviteToken] = useState('')
  const [inviteRows, setInviteRows] = useState([])
  const [inviteMessage, setInviteMessage] = useState('')
  const [inviteMaxUses, setInviteMaxUses] = useState('1')
  const [shareExpenses, setShareExpenses] = useState(true)
  const [shareTasks, setShareTasks] = useState(true)
  const [removingMemberId, setRemovingMemberId] = useState('')
  const [confirmRemoveId, setConfirmRemoveId] = useState('')
  const [confirmRevokeToken, setConfirmRevokeToken] = useState('')
  const [showLinks, setShowLinks] = useState(false)
  const [lookups, setLookups] = useState({ categories: [], banks: [], members: [] })
  const [expenseSummary, setExpenseSummary] = useState([])
  const [lookupUsage, setLookupUsage] = useState({ categories: {}, banks: {} })
  const [goals, setGoals] = useState([])
  const [streakDays, setStreakDays] = useState(0)
  const [categoryFilters, setCategoryFilters] = useState([])
  const [hoverCategory, setHoverCategory] = useState('')
  const [paidByFilter, setPaidByFilter] = useState([])
  const [heldPaidById, setHeldPaidById] = useState('')
  const [period, setPeriod] = useState('month')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [toast, setToast] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refreshVersion = useRef(0)
  const paidByHoldTimer = useRef(null)
  const paidByHoldOrigin = useRef(null)
  const pendingHistoryPaidById = useRef('')
  const paidByLongPressTriggered = useRef(false)

  const today = todayISO()
  const startDate = periodStart(period, today, customStart)
  const endDate = period === 'custom' ? (customEnd || today) : today
  const fetchStartDate = dashboardFetchStart(period, startDate, endDate, today)
  const refresh = useCallback(async () => {
    const requestVersion = ++refreshVersion.current
    try {
      setError('')
      const [l, summary, usageRows, g, streak] = await Promise.all([
        getLookups(user.id),
        getDashboardExpenseSummary(fetchStartDate, today),
        getLookupUsage(fetchStartDate, today),
        getGoals(),
        getExpenseLoggingStreak(today),
      ])
      if (requestVersion !== refreshVersion.current) return
      setLookups(l)
      setExpenseSummary(summary)
      const usage = { categories: {}, banks: {} }
      for (const row of usageRows) {
        const key = row.lookup_type === 'category' ? 'categories' : 'banks'
        usage[key][row.lookup_id] = Number(row.expense_count)
      }
      setLookupUsage(usage)
      setGoals(g)
      setStreakDays(streak)
    } catch (e) {
      if (requestVersion === refreshVersion.current) setError(e.message || 'Could not load data')
    } finally {
      if (requestVersion === refreshVersion.current) setLoading(false)
    }
  }, [fetchStartDate, today, user.id])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => () => window.clearTimeout(paidByHoldTimer.current), [])

  const name = (list, id) => list.find((x) => x.id === id)?.name ?? '—'
  const filteredExpenses = expenseSummary.filter((expense) =>
    expense.spent_on >= startDate &&
    expense.spent_on <= endDate &&
    (!categoryFilters.length || categoryFilters.includes(expense.category_id)) &&
    (!paidByFilter.length || paidByFilter.includes(expense.paid_by))
  )
  const filteredExpenseCount = filteredExpenses.reduce((count, expense) => count + Number(expense.expense_count), 0)
  const periodTotal = filteredExpenses.reduce((total, expense) => total + Number(expense.total), 0)
  const currentMonthExpenses = expenseSummary.filter((expense) =>
    expense.spent_on >= monthStart(today) && expense.spent_on <= today
  )
  const goalSpent = (goal) => currentMonthExpenses.reduce((total, expense) => {
    if (goal.goal_type === 'category' && expense.category_id !== goal.category_id) return total
    if (goal.visibility === 'personal' && expense.paid_by !== goal.created_by) return total
    return total + Number(expense.total)
  }, 0)
  const goalLabel = (goal) => `${goal.visibility === 'shared' ? 'Shared' : 'Personal'} · ${name(lookups.members, goal.created_by)}`
  const monthlyGoals = goals.filter((goal) => goal.goal_type === 'monthly')
  const categoryChartExpenses = expenseSummary.filter((expense) =>
    expense.spent_on >= startDate &&
    expense.spent_on <= endDate &&
    (!paidByFilter.length || paidByFilter.includes(expense.paid_by))
  )
  const categoryTotals = new Map()
  for (const expense of categoryChartExpenses) {
    categoryTotals.set(expense.category_id, (categoryTotals.get(expense.category_id) || 0) + Number(expense.total))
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
    category.goals.length > 0 && (!categoryFilters.length || categoryFilters.includes(category.id))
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
    dailyTotals.set(expense.spent_on, (dailyTotals.get(expense.spent_on) || 0) + Number(expense.total))
    const categoryTotalsForDay = dailyCategoryTotals.get(expense.spent_on)
    if (categoryTotalsForDay) {
      categoryTotalsForDay.set(expense.category_id, (categoryTotalsForDay.get(expense.category_id) || 0) + Number(expense.total))
    }
  }
  const maxDailyTotal = Math.max(0, ...dailyTotals.values())

  const me = lookups.members.find((member) => member.id === user.id)
  const firstName = me?.name?.split(' ')[0] || user.email?.split('@')[0] || 'there'
  const initials = (value) => (value || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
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
  for (const expense of expenseSummary) {
    if (expense.spent_on < prevStart || expense.spent_on > prevEnd) continue
    if (categoryFilters.length && !categoryFilters.includes(expense.category_id)) continue
    if (paidByFilter.length && !paidByFilter.includes(expense.paid_by)) continue
    prevTotal += Number(expense.total)
    prevCategoryTotals.set(expense.category_id, (prevCategoryTotals.get(expense.category_id) || 0) + Number(expense.total))
  }
  const periodChange = periodTotal - prevTotal
  const monthDelta = prevTotal >= MIN_PERCENT_COMPARISON_BASELINE
    ? Math.round((periodChange / prevTotal) * 100)
    : null
  const showMonthDelta = monthDelta !== null && Math.abs(monthDelta) <= MAX_PERCENT_COMPARISON
  const hasPeriodComparison = prevTotal > 0 || periodTotal > 0
  const compareLabel = period === 'month' ? 'vs last month' : 'vs previous period'
  const trendFor = (categoryId, total) => {
    const before = prevCategoryTotals.get(categoryId) || 0
    if (!before) return null
    const pct = Math.round(((total - before) / before) * 100)
    return { dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat', text: `${pct > 0 ? '▲' : pct < 0 ? '▼' : '•'} ${Math.abs(pct)}%` }
  }

  const dailyAverage = chartDays.length ? periodTotal / chartDays.length : 0
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()
  const paceFraction = Number(today.slice(8, 10)) / daysInMonth

  // Who paid (period + category filters, ignoring the person filter so the split stays meaningful)
  const memberTotals = new Map()
  for (const expense of expenseSummary) {
    if (expense.spent_on < startDate || expense.spent_on > endDate) continue
    if (categoryFilters.length && !categoryFilters.includes(expense.category_id)) continue
    memberTotals.set(expense.paid_by, (memberTotals.get(expense.paid_by) || 0) + Number(expense.total))
  }
  const paidRows = lookups.members
    .map((member) => ({ id: member.id, name: member.name, total: memberTotals.get(member.id) || 0 }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)
  const paidTotal = paidRows.reduce((sum, row) => sum + row.total, 0)

  // Last six months (category + person filters)
  const monthTotals = new Map()
  for (const expense of expenseSummary) {
    if (categoryFilters.length && !categoryFilters.includes(expense.category_id)) continue
    if (paidByFilter.length && !paidByFilter.includes(expense.paid_by)) continue
    const key = expense.spent_on.slice(0, 7)
    monthTotals.set(key, (monthTotals.get(key) || 0) + Number(expense.total))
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
  const heroGoal = period === 'month' ? monthlyGoals[0] : null
  // Spending by bank follows every dashboard filter.
  const bankTotals = new Map()
  for (const expense of filteredExpenses) {
    if (!expense.bank_id) continue
    bankTotals.set(expense.bank_id, (bankTotals.get(expense.bank_id) || 0) + Number(expense.total))
  }
  const bankSorted = [...bankTotals].map(([id, total]) => ({ id, name: name(lookups.banks, id), total })).sort((a, b) => b.total - a.total)
  const bankRows = bankSorted.length > 6
    ? [...bankSorted.slice(0, 5), { id: '__others', name: 'Others', total: bankSorted.slice(5).reduce((sum, row) => sum + row.total, 0) }]
    : bankSorted

  async function showHistory(date = '', categoryId = '', paidById = '') {
    setHistoryDate(date)
    setHistoryCategoryId(categoryId)
    setHistoryPaidById(paidById)
    setHistoryOpen(true)
    setHistoryReload((current) => current + 1)
  }

  function getBudgetAlert(savedExpense) {
    const monthStartDate = monthStart(today)
    const crossedGoals = goals.map((goal) => {
      if (goal.goal_type !== 'category') return null
      const target = Number(goal.amount)
      const previousSpent = currentMonthExpenses.reduce((total, expense) => {
        if (expense.category_id !== goal.category_id) return total
        if (goal.visibility === 'personal' && expense.paid_by !== goal.created_by) return total
        return total + Number(expense.total)
      }, 0)
      const editingExpenseCounts = editingExpense &&
        editingExpense.spent_on >= monthStartDate &&
        editingExpense.spent_on <= today &&
        editingExpense.category_id === goal.category_id &&
        (goal.visibility === 'shared' || editingExpense.paid_by === goal.created_by)
      const adjustedPreviousSpent = previousSpent - (editingExpenseCounts ? Number(editingExpense.amount) : 0)
      const savedInGoal = savedExpense.spent_on >= monthStartDate &&
        savedExpense.spent_on <= today &&
        savedExpense.category_id === goal.category_id &&
        (goal.visibility === 'shared' || savedExpense.paid_by === goal.created_by)
      const nextSpent = adjustedPreviousSpent + (savedInGoal ? Number(savedExpense.amount) : 0)
      if (adjustedPreviousSpent >= target * 0.8 || nextSpent < target * 0.8) return null
      return `${name(lookups.categories, goal.category_id)} is ${Math.round((nextSpent / target) * 100)}% used`
    }).filter(Boolean)
    return crossedGoals.length ? `Budget alert: ${crossedGoals.join('; ')}.` : ''
  }

  async function removeExpense(expense) {
    if (!window.confirm('Delete this expense? This action cannot be undone.')) return false
    setDeletingId(expense.id)
    try {
      await deleteExpense(expense.id)
      await refresh()
      setHistoryReload((current) => current + 1)
      setToast({ title: 'Expense deleted', tone: 'neutral' })
      setTimeout(() => setToast(''), 2200)
      return true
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
        const token = await createMemberInvite(user.id, 1, shareExpenses, shareTasks)
        invites = await getMemberInvites(user.id)
        setInviteToken(token)
      } else {
        setInviteToken(invites[0].token)
        setShareExpenses(invites[0].share_expenses !== false)
        setShareTasks(invites[0].share_tasks !== false)
      }
      setInviteRows(invites)
      const selectedToken = invites[0]?.token
      const selected = invites.find((invite) => invite.token === selectedToken)
      if (selected) {
        setInviteToken(selected.token)
        setShareExpenses(selected.share_expenses !== false)
        setShareTasks(selected.share_tasks !== false)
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
    if (!shareExpenses && !shareTasks) {
      setInviteMessage('Select at least one item to share')
      return
    }
    setInviteLoading(true)
    setInviteMessage('')
    try {
      const maxUses = inviteMaxUses === 'unlimited' ? null : Number(inviteMaxUses)
      const token = await createMemberInvite(user.id, maxUses, shareExpenses, shareTasks)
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
    const selected = inviteRows.find((invite) => invite.token === token)
    if (selected) {
      setShareExpenses(selected.share_expenses !== false)
      setShareTasks(selected.share_tasks !== false)
    }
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
      setHistoryReload((current) => current + 1)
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

  function togglePaidByFilter(memberId) {
    if (paidByLongPressTriggered.current) {
      paidByLongPressTriggered.current = false
      return
    }
    setPaidByFilter((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId]
    )
  }

  function startPaidByHold(event) {
    if (event.pointerType !== 'touch') return
    const memberId = event.target.closest('[data-paid-by-id]')?.dataset.paidById
    if (!memberId) return
    window.clearTimeout(paidByHoldTimer.current)
    paidByLongPressTriggered.current = false
    pendingHistoryPaidById.current = ''
    setHeldPaidById('')
    paidByHoldOrigin.current = { x: event.clientX, y: event.clientY }
    paidByHoldTimer.current = window.setTimeout(() => {
      paidByLongPressTriggered.current = true
      pendingHistoryPaidById.current = memberId
      setHeldPaidById(memberId)
    }, 550)
  }

  function cancelPaidByHold() {
    window.clearTimeout(paidByHoldTimer.current)
    paidByHoldOrigin.current = null
    pendingHistoryPaidById.current = ''
    paidByLongPressTriggered.current = false
    setHeldPaidById('')
  }

  function finishPaidByHold() {
    window.clearTimeout(paidByHoldTimer.current)
    paidByHoldOrigin.current = null
    const memberId = pendingHistoryPaidById.current
    pendingHistoryPaidById.current = ''
    if (!memberId) return
    window.setTimeout(() => showHistory('', '', memberId), 0)
    window.setTimeout(() => {
      setHeldPaidById('')
      paidByLongPressTriggered.current = false
    }, 400)
  }

  function movePaidByHold(event) {
    const origin = paidByHoldOrigin.current
    if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) cancelPaidByHold()
  }

  function addForCurrentView() {
    if (activeView === 'expenses') setOpen(true)
    else if (activeView === 'reminders') setTaskAddOpen(true)
    else if (activeView === 'habits') setHabitAddToken((current) => current + 1)
    else setAddChoiceOpen(true)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-title">
          <span className="eyebrow">Habits</span>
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
          <Notifications userId={user.id} onOpenModule={setActiveView} />
          {activeView === 'expenses' && <span className="streak-indicator" aria-label={`${streakDays} day expense logging streak`}>
            <svg className={`streak-icon${streakDays > 0 ? ' lit' : ''}`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12.5 2s5.5 4.6 5.5 10.2A6 6 0 0 1 12 18a6 6 0 0 1-6-5.8c0-2.2 1.1-3.8 1.1-3.8s1.3 1.7 2.6 1.9C9.4 6.8 12.5 2 12.5 2Z" />
            </svg>
            {streakDays}
          </span>}
          <button
            type="button"
            className={`settings-nav-btn${activeView === 'settings' ? ' active' : ''}`}
            aria-label="Settings"
            aria-current={activeView === 'settings' ? 'page' : undefined}
            onClick={() => setActiveView('settings')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" />
            </svg>
          </button>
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
          <button type="button" className={`bottom-nav-button${activeView === 'reminders' ? ' active' : ''}`} aria-current={activeView === 'reminders' ? 'page' : undefined} onClick={() => setActiveView('reminders')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4" y="5" width="16" height="16" rx="2" />
              <path d="M8 3v4M16 3v4M8 11h8M8 15h5" />
            </svg>
            <span>Tasks</span>
          </button>
          <button type="button" className={`bottom-nav-button${activeView === 'habits' ? ' active' : ''}`} aria-current={activeView === 'habits' ? 'page' : undefined} onClick={() => setActiveView('habits')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12.5 2s5.5 4.6 5.5 10.2A6 6 0 0 1 12 18a6 6 0 0 1-6-5.8c0-2.2 1.1-3.8 1.1-3.8s1.3 1.7 2.6 1.9C9.4 6.8 12.5 2 12.5 2Z" />
              <path d="M9 21h6" />
            </svg>
            <span>Habits</span>
          </button>
          <LongPressButton
            className="add-btn"
            aria-label="Add"
            title="Add to this screen; long press to choose expense, task or habit"
            onClick={addForCurrentView}
            onLongPress={() => setAddChoiceOpen(true)}
          >
            <span className="plus" aria-hidden="true">+</span>
          </LongPressButton>
        </div>

        <DayEndReminder userId={user.id} activeView={activeView} onOpen={setActiveView} />

        {activeView === 'expenses' && inviteNotice && <p className={inviteNotice.startsWith('Invite accepted') ? 'invite-message' : 'error'} role="status">{inviteNotice}</p>}
        {activeView === 'expenses' && error && <p className="error">{error}</p>}

        <section className={`dashboard${loading ? ' is-loading' : ''}`} hidden={activeView !== 'expenses'}>
          <Overview
            period={period}
            today={today}
            startDate={startDate}
            endDate={endDate}
            customStart={customStart}
            customEnd={customEnd}
            setPeriod={setPeriod}
            setCustomStart={setCustomStart}
            setCustomEnd={setCustomEnd}
            dateLabel={dateLabel}
            filteredExpenseCount={filteredExpenseCount}
            hasPeriodComparison={hasPeriodComparison}
            periodChange={periodChange}
            showMonthDelta={showMonthDelta}
            monthDelta={monthDelta}
            prevTotal={prevTotal}
            compareLabel={compareLabel}
            onShowGoals={() => setGoalsOpen(true)}
            onShowHistory={() => showHistory()}
            onCategoryLongPress={setCategoryActionId}
            showCategoryGoals={showCategoryGoals}
            setShowCategoryGoals={setShowCategoryGoals}
            hasCategoryGoals={hasCategoryGoals}
            categoryGoalRows={categoryGoalRows}
            categoryPieRows={categoryPieRows}
            categoryChartTotal={categoryChartTotal}
            categoryFilters={categoryFilters}
            setCategoryFilters={setCategoryFilters}
            hoverCategory={hoverCategory}
            setHoverCategory={setHoverCategory}
            lookups={lookups}
            trendFor={trendFor}
            goalSpent={goalSpent}
            goalLabel={goalLabel}
            heroGoal={heroGoal}
            paceFraction={paceFraction}
            onAddExpense={() => setOpen(true)}
          />
          <div className="skeleton sk-lg" aria-hidden="true" />
          <div className="skeleton sk-md" aria-hidden="true" />

          <section className="card dashboard-card">
            <div className="dashboard-card-heading dashboard-view-heading">
              <div>
                <h2>{showMonthlyGoals ? 'Monthly goals' : 'Monthly expenses'}</h2>
              </div>
              {monthlyGoals.length > 0 && (
                <button
                  type="button"
                  className="dashboard-view-toggle"
                  onClick={() => setShowMonthlyGoals((show) => !show)}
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
                <DailyChart
                  chartDays={chartDays}
                  dailyTotals={dailyTotals}
                  dailyCategoryTotals={dailyCategoryTotals}
                  maxDailyTotal={maxDailyTotal}
                  dailyAverage={dailyAverage}
                  filteredExpensesCount={filteredExpenseCount}
                  startDate={startDate}
                  endDate={endDate}
                  today={today}
                  dateLabel={dateLabel}
                  categoryFilter={categoryFilters.length === 1 ? categoryFilters[0] : ''}
                  lookups={lookups}
                  name={name}
                  onSelectDate={showHistory}
                />
              )}
            </div>
          </section>

          {paidRows.length > 0 && lookups.members.length > 1 && (
            <section
              className="card dashboard-card person-spending"
              onPointerDown={startPaidByHold}
              onPointerMove={movePaidByHold}
              onPointerUp={finishPaidByHold}
              onPointerCancel={cancelPaidByHold}
              onContextMenu={(event) => event.preventDefault()}
            >
              <div className="dashboard-card-heading">
                <h2>Who paid</h2>
              </div>
              <div className="split-bar" role="group" aria-label="Filter expenses by person">
                {paidRows.map((row, index) => (
                  <button
                    type="button"
                    key={row.id}
                    className={`split-bar-segment${paidByFilter.includes(row.id) ? ' selected' : ''}${heldPaidById === row.id ? ' long-pressed' : ''}`}
                    data-paid-by-id={row.id}
                    style={{ flex: `${row.total} 1 0`, backgroundColor: SHADES[index % SHADES.length] }}
                    onClick={() => togglePaidByFilter(row.id)}
                    aria-label={`Filter by ${row.name}, ${fmt(row.total)}`}
                    aria-pressed={paidByFilter.includes(row.id)}
                    title={`${row.name}: ${fmt(row.total)}`}
                  />
                ))}
              </div>
              <ul className="split-legend">
                {paidRows.map((row, index) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={`split-legend-button${paidByFilter.includes(row.id) ? ' selected' : ''}${heldPaidById === row.id ? ' long-pressed' : ''}`}
                      data-paid-by-id={row.id}
                      onClick={() => togglePaidByFilter(row.id)}
                      aria-pressed={paidByFilter.includes(row.id)}
                    >
                      <i style={{ backgroundColor: SHADES[index % SHADES.length] }} />
                      <span>{row.name}</span>
                      <strong>{fmt(row.total)}</strong>
                      <small>{Math.round((row.total / paidTotal) * 100)}%</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {bankRows.length > 0 && (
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
        {activeView === 'habits' && (
          <Suspense fallback={<p className="muted" role="status">Loading habits…</p>}>
            <Habits user={user} addToken={habitAddToken} onAddHandled={() => setHabitAddToken(0)} notice={habitNotice} />
          </Suspense>
        )}
        {activeView === 'reminders' && <TasksPanel user={user} members={lookups.members} reloadToken={tasksReload} onAdd={() => setTaskAddOpen(true)} />}
        {activeView === 'settings' && (
          <Settings
            user={user}
            memberName={lookups.members.find((member) => member.id === user.id)?.name || ''}
            onSignOut={onSignOut}
            onNameUpdated={(updatedName) => setLookups((current) => ({
              ...current,
              members: current.members.map((member) => member.id === user.id ? { ...member, name: updatedName } : member),
            }))}
          />
        )}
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
            <button type="button" className="add-choice-option" onClick={() => { setAddChoiceOpen(false); setActiveView('habits'); setHabitAddToken((current) => current + 1) }}>
              <span className="add-choice-icon" aria-hidden="true">🔥</span>
              <span><strong>Add habit</strong><small>Track a streak alone or with friends</small></span>
              <span aria-hidden="true">›</span>
            </button>
          </section>
        </div>
      )}

      {categoryActionId && (
        <div className="backdrop" onClick={() => setCategoryActionId('')}>
          <section className="sheet add-choice" role="dialog" aria-modal="true" aria-labelledby="category-action-title" onClick={(event) => event.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="category-action-title">
                {`What would you like to do with ${lookups.categories.find((category) => category.id === categoryActionId)?.name || 'this category'}?`}
              </h2>
              <button type="button" className="x" onClick={() => setCategoryActionId('')} aria-label="Close">×</button>
            </div>
            <button type="button" className="add-choice-option" onClick={() => {
              setCategoryEditId(categoryActionId)
              setCategoryActionId('')
              setOpen(true)
            }}>
              <span className="add-choice-icon" aria-hidden="true">✎</span>
              <span><strong>Edit category</strong><small>Update its category details</small></span>
              <span aria-hidden="true">›</span>
            </button>
            <button type="button" className="add-choice-option" onClick={() => {
              setCategoryGoalId(categoryActionId)
              setCategoryActionId('')
              setGoalsOpen(true)
            }}>
              <span className="add-choice-icon" aria-hidden="true">◎</span>
              <span><strong>Add/edit category goal</strong><small>Set a monthly limit for this category</small></span>
              <span aria-hidden="true">›</span>
            </button>
            <button type="button" className="add-choice-option" onClick={() => {
              const categoryId = categoryActionId
              setCategoryActionId('')
              showHistory('', categoryId)
            }}>
              <span className="add-choice-icon" aria-hidden="true">◷</span>
              <span><strong>View history</strong><small>See expenses in this category</small></span>
              <span aria-hidden="true">›</span>
            </button>
          </section>
        </div>
      )}

      {(open || editingExpense) && (
        <AddExpense
          key={editingExpense?.id ?? `new-${categoryEditId}`}
          open={open || Boolean(editingExpense)}
          initial={editingExpense}
          initialCategoryEditId={categoryEditId}
          categories={lookups.categories.filter((category) =>
            category.id === categoryEditId ||
            (!category.hidden && (!category.owner_id || category.owner_id === user.id))
          )}
          banks={lookups.banks.filter((bank) =>
            !bank.hidden && (!bank.owner_id || bank.owner_id === user.id)
          )}
          lookupUsage={lookupUsage}
          payers={lookups.members}
          currentUserId={user.id}
          onLookupAdded={refresh}
          onRefreshLookups={refresh}
          onClose={() => { setOpen(false); setEditingExpense(null); setCategoryEditId('') }}
          onSave={async (values) => {
            const wasEditing = Boolean(editingExpense)
            const savedExpense = editingExpense
              ? await updateExpense(editingExpense.id, values)
              : await addExpense(values)
            const budgetAlert = getBudgetAlert(savedExpense)
            setToast({
              title: wasEditing ? 'Expense updated' : 'Expense added',
              detail: budgetAlert || `${fmt(Number(savedExpense.amount))} · ${name(lookups.categories, savedExpense.category_id)}`,
              tone: budgetAlert ? 'warning' : 'success',
            })
            refresh()
            window.setTimeout(() => setToast(''), budgetAlert ? 4000 : 2200)
            if (historyOpen) setHistoryReload((current) => current + 1)
            return savedExpense
          }}
          onDelete={async (expenseId) => {
            await deleteExpense(expenseId)
            await refresh()
            setHistoryReload((current) => current + 1)
            setToast({ title: 'Expense deleted', tone: 'neutral' })
            window.setTimeout(() => setToast(''), 2200)
          }}
        />
      )}
      {taskAddOpen && (
        <TaskSheet
          user={user}
          members={lookups.members}
          onClose={() => setTaskAddOpen(false)}
          onSaved={(savedTask) => {
            setTaskAddOpen(false)
            setTasksReload((current) => current + 1)
            setToast({ title: 'Task added', detail: savedTask?.title })
            setTimeout(() => setToast(''), 2200)
          }}
        />
      )}
      {goalsOpen && (
        <GoalsSheet
          key={categoryGoalId || 'all-goals'}
          user={user}
          lookups={lookups}
          initialCategoryId={categoryGoalId}
          onClose={() => { setGoalsOpen(false); setCategoryGoalId(''); refresh() }}
        />
      )}
      {historyOpen && (
        <History
          key={`${historyDate || 'all'}-${historyCategoryId || 'all'}-${historyPaidById || 'all'}`}
          reloadToken={historyReload}
          deletingId={deletingId}
          lookups={lookups}
          userId={user.id}
          today={today}
          initialDate={historyDate}
          initialCategoryId={historyCategoryId}
          initialPaidById={historyPaidById}
          onClose={() => setHistoryOpen(false)}
          onEdit={setEditingExpense}
          onDelete={removeExpense}
        />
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
              <div className="share-section-heading">
                <h3 id="invite-someone-title">Create a share link</h3>
                <span>Private invite</span>
              </div>
              <p className="share-description">Choose what this link gives someone access to.</p>
              <div className="share-permissions" role="group" aria-label="Share permissions">
                <button
                  type="button"
                  className={`permission-card${shareExpenses ? ' selected' : ''}`}
                  aria-pressed={shareExpenses}
                  onClick={() => setShareExpenses((value) => !value)}
                >
                  <span className="permission-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/></svg>
                  </span>
                  <span className="permission-text"><strong>Expenses</strong><small>View and add shared expenses</small></span>
                  <span className="permission-check" aria-hidden="true">{shareExpenses ? '✓' : ''}</span>
                </button>
                <button
                  type="button"
                  className={`permission-card${shareTasks ? ' selected' : ''}`}
                  aria-pressed={shareTasks}
                  onClick={() => setShareTasks((value) => !value)}
                >
                  <span className="permission-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.5 2.5L16 9"/></svg>
                  </span>
                  <span className="permission-text"><strong>Tasks</strong><small>View and manage shared tasks</small></span>
                  <span className="permission-check" aria-hidden="true">{shareTasks ? '✓' : ''}</span>
                </button>
              </div>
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
                              <small className="invite-permission-label">
                                {invite.share_expenses && invite.share_tasks
                                  ? 'Expenses + tasks'
                                  : invite.share_expenses
                                    ? 'Expenses only'
                                    : 'Tasks only'}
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
      <Toast toast={toast} />
    </div>
  )
}