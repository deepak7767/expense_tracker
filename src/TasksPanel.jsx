import { useEffect, useState } from 'react'
import { deleteTask, getHiddenTaskIds, getTaskCategories, getTasks, hideTask, unhideTask, updateTask } from './db.js'
import TaskSheet from './TaskSheet.jsx'

const isoDate = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const todayISO = () => isoDate(new Date())
const parseDate = (value) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const daysFromToday = (value) => Math.round((parseDate(value) - parseDate(todayISO())) / 86400000)
const formatDate = (value) => {
  const date = parseDate(value)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return new Intl.DateTimeFormat('en-IN', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}
const formatTime = (value) => {
  if (!value) return ''
  const [hours, minutes] = value.split(':').map(Number)
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, hours, minutes))
}
const initials = (value) => (value || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
const BUCKETS = [
  ['overdue', 'Overdue'],
  ['today', 'Today'],
  ['week', 'Next 7 days'],
  ['later', 'Later'],
  ['none', 'No deadline'],
  ['done', 'Completed'],
]

const bucketOf = (task) => {
  if (task.is_done) return 'done'
  if (!task.due_on) return 'none'
  const days = daysFromToday(task.due_on)
  if (days < 0) return 'overdue'
  if (days === 0) return 'today'
  if (days <= 7) return 'week'
  return 'later'
}

const dueText = (task) => {
  if (!task.due_on) return 'No deadline'
  const days = daysFromToday(task.due_on)
  let text
  if (task.is_done) text = `Due ${formatDate(task.due_on)}`
  else if (days < 0) text = `${-days} ${days === -1 ? 'day' : 'days'} overdue`
  else if (days === 0) text = 'Due today'
  else if (days === 1) text = 'Due tomorrow'
  else if (days <= 7) text = `Due in ${days} days`
  else text = `Due ${formatDate(task.due_on)}`
  return task.due_time ? `${text} at ${formatTime(task.due_time)}` : text
}

const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

export default function TasksPanel({ user, members, reloadToken, onAdd }) {
  const [tasks, setTasks] = useState([])
  const [hiddenTaskIds, setHiddenTaskIds] = useState([])
  const [categories, setCategories] = useState([])
  const [filter, setFilter] = useState('open')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [editingTask, setEditingTask] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getTasks(), getTaskCategories(), getHiddenTaskIds(user.id)])
      .then(([taskRows, categoryRows, hiddenIds]) => {
        if (!active) return
        setTasks(taskRows)
        setCategories(categoryRows)
        setHiddenTaskIds(hiddenIds)
      })
      .catch((e) => {
        if (active) setError(e.message || 'Could not load tasks')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reloadToken, user.id])

  async function toggleTask(task) {
    setBusyId(task.id)
    setError('')
    try {
      const updated = await updateTask(task.id, { is_done: !task.is_done })
      setTasks((current) => current.map((item) => item.id === task.id ? updated : item))
    } catch (e) {
      setError(e.message || 'Could not update task')
    } finally {
      setBusyId('')
    }
  }

  async function removeTask(task) {
    setBusyId(task.id)
    setError('')
    try {
      await deleteTask(task.id)
      setTasks((current) => current.filter((item) => item.id !== task.id))
      setConfirmId('')
    } catch (e) {
      setError(e.message || 'Could not delete task')
    } finally {
      setBusyId('')
    }
  }

  async function setTaskHidden(task, hidden) {
    setBusyId(task.id)
    setError('')
    try {
      if (hidden) {
        await hideTask(task.id, user.id)
        setHiddenTaskIds((current) => current.includes(task.id) ? current : [...current, task.id])
      } else {
        await unhideTask(task.id, user.id)
        setHiddenTaskIds((current) => current.filter((id) => id !== task.id))
      }
    } catch (e) {
      setError(e.message || `Could not ${hidden ? 'hide' : 'restore'} task`)
    } finally {
      setBusyId('')
    }
  }

  const availableTasks = tasks.filter((task) => !hiddenTaskIds.includes(task.id))
  const hiddenTasks = tasks.filter((task) => hiddenTaskIds.includes(task.id))
  const openTasks = availableTasks.filter((task) => !task.is_done)
  const doneCount = availableTasks.length - openTasks.length
  const overdueCount = openTasks.filter((task) => bucketOf(task) === 'overdue').length
  const todayCount = openTasks.filter((task) => bucketOf(task) === 'today').length
  const percentDone = availableTasks.length ? Math.round((doneCount / availableTasks.length) * 100) : 0

  const visibleTasks = filter === 'hidden'
    ? hiddenTasks
    : availableTasks.filter((task) => filter === 'all' || (filter === 'open' ? !task.is_done : task.is_done))
  const groups = BUCKETS
    .map(([key, label]) => ({ key, label, items: visibleTasks.filter((task) => bucketOf(task) === key) }))
    .filter((group) => group.items.length > 0)

  const summaryParts = [
    overdueCount > 0 && `${overdueCount} overdue`,
    todayCount > 0 && `${todayCount} due today`,
  ].filter(Boolean)

  return (
    <section className="tasks-panel" aria-labelledby="tasks-title">
      <header className="tasks-heading">
        <h2 id="tasks-title">Tasks</h2>
      </header>

      {!loading && availableTasks.length > 0 && (
        <section className="card task-hero" aria-label="Task summary">
          <div className="task-hero-top">
            <div>
              <strong className="task-hero-count">{openTasks.length}</strong>
              <span className="task-hero-label">{openTasks.length === 1 ? 'task to do' : 'tasks to do'}</span>
            </div>
            {summaryParts.length > 0 ? (
              <span className={`task-hero-flag${overdueCount > 0 ? ' overdue' : ' today'}`}>{summaryParts.join(' · ')}</span>
            ) : (
              <span className="task-hero-flag ok">{openTasks.length === 0 ? 'All caught up' : 'Nothing for today'}</span>
            )}
          </div>
          <div className="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percentDone} aria-label="Completed tasks">
            <span style={{ width: `${percentDone}%` }} />
          </div>
          <span className="task-hero-foot">{doneCount} of {tasks.length} completed</span>
        </section>
      )}

      <div className="task-filters" role="group" aria-label="Filter tasks">
        {[
          ['open', 'To do', openTasks.length],
          ['all', 'All', availableTasks.length],
          ['done', 'Completed', doneCount],
          ['hidden', 'Hidden', hiddenTasks.length],
        ].map(([value, label, count]) => (
          <button type="button" key={value} className={`task-filter${filter === value ? ' selected' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}<span className="task-filter-count">{count}</span>
          </button>
        ))}
      </div>

      {(filter === 'done' || filter === 'hidden') && (
        <p className="task-retention-note">
          Completed tasks are automatically deleted 30 days after completion. Hiding a task only removes it from your view.
        </p>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {loading ? (
        <>
          <div className="skeleton show sk-lg" aria-label="Loading tasks" />
          <div className="skeleton show sk-sm" aria-hidden="true" />
          <div className="skeleton show sk-sm" aria-hidden="true" />
        </>
      ) : visibleTasks.length === 0 ? (
        <section className="card empty-state task-empty">
          <Icon><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.8 2.8L16.2 9.5" /></Icon>
          <p className="muted">
            {filter === 'done' ? 'No completed tasks yet.' : filter === 'hidden' ? 'No hidden tasks.' : filter === 'open' && tasks.length > 0 ? 'You’re all caught up.' : 'No tasks yet.'}
          </p>
          {filter === 'open' && onAdd && <button type="button" className="mini" onClick={onAdd}>Add a task</button>}
        </section>
      ) : (
        <div className="task-groups">
          {groups.map((group) => (
            <section className="task-group" key={group.key} aria-label={group.label}>
              <h3 className={`task-group-head ${group.key}`}>
                <span>{group.label}</span>
                <span className="task-group-count">{group.items.length}</span>
              </h3>
              <ul className="task-list">
                {group.items.map((task) => {
                  const bucket = bucketOf(task)
                  const creator = members.find((member) => member.id === task.created_by)
                  const categoryName = categories.find((category) => category.id === task.category_id)?.name ?? 'Other'
                  const mine = task.created_by === user.id
                  const assignee = members.find((member) => member.id === task.assignee_id)
                  const hidden = hiddenTaskIds.includes(task.id)
                  return (
                    <li className={`task-card ${bucket}${task.is_done ? ' done' : ''}`} key={task.id}>
                      <div className="task-main">
                        <button
                          type="button"
                          className="task-check"
                          aria-label={task.is_done ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`}
                          aria-pressed={task.is_done}
                          disabled={busyId === task.id || hidden}
                          title={hidden ? 'Restore the task to your view first' : undefined}
                          onClick={() => toggleTask(task)}
                        >
                          {task.is_done && (
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                          )}
                        </button>
                        <div className="task-copy">
                          <strong>{task.title}</strong>
                          {task.description && <p>{task.description}</p>}
                          <div className="task-meta">
                            <span className={`task-tag due ${bucket}`}>
                              <Icon><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17" /></Icon>
                              {dueText(task)}
                            </span>
                            <span className="task-tag">{categoryName}</span>
                            {task.assignee_id && (
                              <span className="task-tag">
                                <Icon><circle cx="12" cy="8" r="3.5" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></Icon>
                                {task.assignee_id === user.id ? 'Assigned to you' : `Assigned to ${assignee?.name ?? 'a connected person'}`}
                              </span>
                            )}
                            <span className="task-tag">
                              {task.visibility === 'shared' ? (
                                <Icon><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></Icon>
                              ) : (
                                <Icon><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Icon>
                              )}
                              {task.visibility === 'shared' ? 'Shared' : 'Personal'}
                            </span>
                          </div>
                          {task.visibility === 'shared' && (
                            <span className="task-creator">
                              <span className="avatar" aria-hidden="true">{initials(mine ? 'You' : creator?.name)}</span>
                              {mine ? 'Added by you' : `Added by ${creator?.name ?? 'a connected person'}`}
                            </span>
                          )}
                        </div>
                        {(mine || task.is_done) && confirmId !== task.id && (
                          <div className="task-actions">
                            {mine && <button type="button" className="icon-action" aria-label={`Edit ${task.title}`} title="Edit task" disabled={busyId === task.id} onClick={() => setEditingTask(task)}>
                              <Icon><path d="m15 5 4 4" /><path d="M4 20h4l11-11a2.8 2.8 0 0 0-4-4L4 16v4Z" /></Icon>
                            </button>}
                            {task.is_done && <button type="button" className="icon-action" aria-label={`${hidden ? 'Restore' : 'Hide'} ${task.title} ${hidden ? 'to' : 'from'} your view`} title={hidden ? 'Restore to your view' : 'Hide from your view'} disabled={busyId === task.id} onClick={() => setTaskHidden(task, !hidden)}>
                              {hidden
                                ? <Icon><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></Icon>
                                : <Icon><path d="m3 3 18 18" /><path d="M10.6 6.2A10.7 10.7 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.1 3.7M6.2 6.2C3.5 8 2 12 2 12s3.5 6 10 6c1.3 0 2.4-.3 3.4-.7" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Icon>}
                            </button>}
                            {mine && !task.is_done && <button type="button" className="icon-action danger" aria-label={`Delete ${task.title}`} title="Delete task" disabled={busyId === task.id} onClick={() => setConfirmId(task.id)}>
                              <Icon><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v5M14 11v5" /></Icon>
                            </button>}
                          </div>
                        )}
                      </div>
                      {confirmId === task.id && (
                        <div className="confirm-box" role="alertdialog" aria-label={`Delete ${task.title}`}>
                          <p>Delete this task?{task.visibility === 'shared' ? ' It will disappear for everyone you share it with.' : ''}</p>
                          <div className="invite-actions">
                            <button type="button" className="mini ghost" onClick={() => setConfirmId('')}>Cancel</button>
                            <button type="button" className="mini danger-btn" disabled={busyId === task.id} onClick={() => removeTask(task)}>{busyId === task.id ? 'Deleting…' : 'Delete'}</button>
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {editingTask && (
        <TaskSheet
          task={editingTask}
          user={user}
          members={members}
          onClose={() => setEditingTask(null)}
          onSaved={(updatedTask) => {
            setTasks((current) => current.map((item) => item.id === updatedTask.id ? updatedTask : item))
            setEditingTask(null)
          }}
        />
      )}
    </section>
  )
}