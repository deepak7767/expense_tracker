import { useEffect, useState } from 'react'
import { deleteGoal, getDashboardExpenseSummary, getGoals, saveGoal } from '../shared/db.js'
import Dropdown from '../shared/Dropdown.jsx'
import { categoryIcon } from '../shared/dashboardUtils.jsx'

const todayISO = () => {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10)
}
const monthStart = () => `${todayISO().slice(0, 7)}-01`
const money = (amount) => {
  const value = Number(amount)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2,
  }).format(value)
}

export default function GoalsSheet({ user, lookups, initialCategoryId = '', onClose }) {
  const [goals, setGoals] = useState([])
  const [expenses, setExpenses] = useState([])
  const [goalType, setGoalType] = useState('monthly')
  const [categoryId, setCategoryId] = useState('')
  const [amount, setAmount] = useState('')
  const [visibility, setVisibility] = useState('personal')
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [error, setError] = useState('')

  async function refresh(categoryId = '') {
    setLoading(true)
    setError('')
    try {
      const startDate = monthStart()
      const endDate = todayISO()
      const [goalRows, expenseRows] = await Promise.all([
        getGoals(),
        getDashboardExpenseSummary(startDate, endDate),
      ])
      setGoals(goalRows)
      setExpenses(expenseRows)
      if (categoryId) {
        const existingGoal = goalRows.find((goal) =>
          goal.goal_type === 'category' &&
          goal.category_id === categoryId &&
          goal.created_by === user.id
        )
        if (existingGoal) {
          setGoalType('category')
          setCategoryId(categoryId)
          setAmount(String(existingGoal.amount))
          setVisibility(existingGoal.visibility)
          setEditingId(existingGoal.id)
        } else {
          setGoalType('category')
          setCategoryId(categoryId)
          setAmount('')
          setVisibility('personal')
          setEditingId('')
        }
      }
    } catch (e) {
      setError(e.message || 'Could not load goals')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh(initialCategoryId) }, [initialCategoryId, user.id])

  function resetForm() {
    setGoalType('monthly')
    setCategoryId('')
    setAmount('')
    setVisibility('personal')
    setEditingId('')
  }

  function edit(goal) {
    setGoalType(goal.goal_type)
    setCategoryId(goal.category_id ?? '')
    setAmount(String(goal.amount))
    setVisibility(goal.visibility)
    setEditingId(goal.id)
    setError('')
  }

  async function submit(e) {
    e.preventDefault()
    const target = Number(amount)
    if (!(target > 0) || !Number.isFinite(target)) {
      setError('Enter a goal amount greater than 0')
      return
    }
    if (goalType === 'category' && !categoryId) {
      setError('Choose a category for this goal')
      return
    }

    setSaving(true)
    setError('')
    try {
      await saveGoal({
        goal_type: goalType,
        category_id: goalType === 'category' ? categoryId : null,
        amount: target,
        visibility,
      }, editingId)
      resetForm()
      await refresh()
    } catch (e2) {
      setError(e2.message || 'Could not save goal')
    } finally {
      setSaving(false)
    }
  }

  async function remove(goal) {
    if (!window.confirm('Delete this goal?')) return
    setDeletingId(goal.id)
    setError('')
    try {
      await deleteGoal(goal.id)
      setGoals((items) => items.filter((item) => item.id !== goal.id))
      if (editingId === goal.id) resetForm()
    } catch (e) {
      setError(e.message || 'Could not delete goal')
    } finally {
      setDeletingId('')
    }
  }

  const start = monthStart()
  const thisMonthExpenses = expenses.filter((expense) => expense.spent_on >= start)
  const currentUserName = lookups.members.find((member) => member.id === user.id)?.name || 'You'
  const editingGoal = goals.find((goal) => goal.id === editingId)
  const selectableCategories = lookups.categories.filter((category) =>
    (!category.hidden || category.id === editingGoal?.category_id) &&
    (!category.owner_id || category.owner_id === (editingGoal?.created_by ?? user.id))
  )

  function spentFor(goal) {
    return thisMonthExpenses.reduce((total, expense) => {
      if (goal.goal_type === 'category' && expense.category_id !== goal.category_id) return total
      if (goal.visibility === 'personal' && expense.paid_by !== goal.created_by) return total
      return total + Number(expense.total)
    }, 0)
  }

  function goalTitle(goal) {
    if (goal.goal_type === 'monthly') return 'Monthly expenses'
    return lookups.categories.find((category) => category.id === goal.category_id)?.name ?? 'Category goal'
  }

  return (
    <div className="backdrop" onClick={onClose}>
      <section className="goals-dialog" role="dialog" aria-modal="true" aria-labelledby="goals-title" onClick={(e) => e.stopPropagation()}>
        <div className="grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="goals-title">{initialCategoryId
            ? `${lookups.categories.find((category) => category.id === initialCategoryId)?.name ?? 'Category'} goal`
            : 'Monthly goals'}</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <p className="muted">Track spending against a monthly limit. Progress resets each month.</p>

        {error && <p className="error" role="alert">{error}</p>}
        {loading ? (
          <div className="skeleton show sk-md" aria-label="Loading goals" />
        ) : goals.length === 0 ? (
          <div className="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" />
            </svg>
            <p className="muted">No goals yet. Set a monthly or category spending limit below.</p>
          </div>
        ) : (
          <ul className="goal-list">
            {goals.map((goal) => {
              const spent = spentFor(goal)
              const target = Number(goal.amount)
              const percent = Math.round((spent / target) * 100)
              const tone = spent > target ? 'over' : percent >= 80 ? 'warn' : ''
              const remaining = target - spent
              const owner = lookups.members.find((member) => member.id === goal.created_by)?.name || currentUserName
              const isOwner = goal.created_by === user.id
              const canEdit = isOwner || goal.visibility === 'shared'
              return (
                <li className="goal-item" key={goal.id}>
                  <div className="goal-heading">
                    <div>
                      <strong>{goalTitle(goal)}</strong>
                      <small>{goal.visibility === 'shared' ? `Shared · ${owner}` : 'Personal'}</small>
                    </div>
                    <div className="goal-item-actions">
                      <span className={`goal-percent ${tone}`}>{percent}%</span>
                      {canEdit && (
                        <div className="history-actions">
                          <button type="button" className="icon-action" onClick={() => edit(goal)} aria-label="Edit goal" title="Edit goal">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m16 4 4 4" />
                              <path d="M4 20l4.25-.85L19 8.4a2.12 2.12 0 0 0-3-3L5.25 16.15 4 20Z" />
                            </svg>
                          </button>
                          {isOwner && (
                            <button type="button" className="icon-action danger" disabled={deletingId === goal.id} onClick={() => remove(goal)} aria-label={deletingId === goal.id ? 'Deleting goal' : 'Delete goal'} title="Delete goal">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M3 6h18" />
                                <path d="M8 6V4h8v2" />
                                <path d="m19 6-1 14H6L5 6" />
                                <path d="M10 11v5M14 11v5" />
                              </svg>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className={`goal-bar ${tone}`} role="progressbar" aria-valuemin="0" aria-valuemax={target} aria-valuenow={Math.min(spent, target)} aria-label={`${goalTitle(goal)} spending progress`}>
                    <span style={{ width: `${Math.min(100, percent)}%` }} />
                  </div>
                  <div className="goal-foot">
                    <span>{money(spent)} of {money(target)}</span>
                    <span className={spent > target ? 'goal-over' : ''}>{spent > target ? `${money(spent - target)} over` : `${money(remaining)} left`}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <form className="goal-form" onSubmit={submit}>
          <h3>{editingId ? 'Edit goal' : 'Set a goal'}</h3>
          <div className="field">
            <span>Goal level</span>
            <Dropdown
              label="Goal level"
              value={goalType}
              onChange={setGoalType}
              options={[
                { value: 'monthly', label: 'Monthly expenses' },
                { value: 'category', label: 'Category' },
              ]}
            />
          </div>
          {goalType === 'category' && (
            <div className="field">
              <span>Category</span>
              <Dropdown
                label="Category"
                value={categoryId}
                onChange={setCategoryId}
                placeholder="Select category"
                required
                options={selectableCategories.map((category) => ({ value: category.id, label: `${categoryIcon(category)} ${category.name}` }))}
              />
            </div>
          )}
          <label className="field">
            <span>Monthly spending limit (₹)</span>
            <input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 10000" required />
          </label>
          <div className="field">
            <span>Who is this for?</span>
            <div className="segmented" role="group" aria-label="Goal visibility">
              <button type="button" className={visibility === 'personal' ? 'on' : ''} aria-pressed={visibility === 'personal'} onClick={() => setVisibility('personal')}>Personal</button>
              <button type="button" className={visibility === 'shared' ? 'on' : ''} aria-pressed={visibility === 'shared'} onClick={() => setVisibility('shared')}>Shared</button>
            </div>
            {visibility === 'shared' && <small className="muted">Shared goals are visible to your connected members.</small>}
          </div>
          <button className="save" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Save goal'}</button>
          {editingId && <button type="button" className="mini ghost" onClick={resetForm}>Cancel editing</button>}
        </form>
      </section>
    </div>
  )
}
