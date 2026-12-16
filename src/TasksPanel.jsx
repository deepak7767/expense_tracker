import { useEffect, useRef, useState } from 'react'
import { deleteTask, getTaskCategories, getTasks, updateTask } from './db.js'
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

const compareTaskPriority = (a, b) =>
  Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) ||
  String(a.due_time || '').localeCompare(String(b.due_time || '')) ||
  String(b.created_at || '').localeCompare(String(a.created_at || '')) ||
  String(a.id).localeCompare(String(b.id))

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
  const [categories, setCategories] = useState([])
  const [filter, setFilter] = useState('open')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [editingTask, setEditingTask] = useState(null)
  const [error, setError] = useState('')
  const [reorderingDate, setReorderingDate] = useState('')
  const swipeOrigin = useRef(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([getTasks(), getTaskCategories()])
      .then(([taskRows, categoryRows]) => {
        if (!active) return
        setTasks(taskRows)
        setCategories(categoryRows)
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

  async function moveTask(task, direction) {
    if (!task.due_on || reorderingDate) return
    const dateTasks = tasks
      .filter((item) => item.due_on === task.due_on && !item.is_done)
      .sort(compareTaskPriority)
    const currentIndex = dateTasks.findIndex((item) => item.id === task.id)
    const targetIndex = currentIndex + direction
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= dateTasks.length) return

    const reordered = [...dateTasks]
    ;[reordered[currentIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[currentIndex]]
    setReorderingDate(task.due_on)
    setError('')
    try {
      const results = await Promise.allSettled(
        reordered.map((item, index) => updateTask(item.id, { sort_order: index }))
      )
      const failure = results.find((result) => result.status === 'rejected')
      if (failure) throw failure.reason
      const updatedTasks = results.map((result) => result.value)
      const updatedById = new Map(updatedTasks.map((item) => [item.id, item]))
      setTasks((current) => current.map((item) => updatedById.get(item.id) ?? item))
    } catch (e) {
      setError(e.message || 'Could not reorder tasks')
      try {
        setTasks(await getTasks())
      } catch (reloadError) {
        setError(`${e.message || 'Could not reorder tasks'}. Could not reload the task order: ${reloadError.message || 'unknown error'}`)
      }
    } finally {
      setReorderingDate('')
    }
  }

  function startFilterSwipe(event) {
    if (event.pointerType !== 'touch' || event.target.closest('button, input, select, a, [role="button"]')) return
    swipeOrigin.current = { x: event.clientX, y: event.clientY }
  }

  function finishFilterSwipe(event) {
    const origin = swipeOrigin.current
    swipeOrigin.current = null
    if (!origin || event.pointerType !== 'touch') return
    const deltaX = event.clientX - origin.x
    const deltaY = event.clientY - origin.y
    if (Math.abs(deltaX) < 55 || Math.abs(deltaX) <= Math.abs(deltaY)) return

    const filters = ['open', 'all', 'done']
    const index = filters.indexOf(filter)
    const nextIndex = Math.max(0, Math.min(filters.length - 1, index + (deltaX < 0 ? 1 : -1)))
    setFilter(filters[nextIndex])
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

  const openTasks = tasks.filter((task) => !task.is_done)
  const doneCount = tasks.length - openTasks.length
  const overdueCount = openTasks.filter((task) => bucketOf(task) === 'overdue').length
  const todayCount = openTasks.filter((task) => bucketOf(task) === 'today').length
  const percentDone = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0

  const visibleTasks = tasks.filter((task) => filter === 'all' || (filter === 'open' ? !task.is_done : task.is_done))
  const groups = BUCKETS
    .map(([key, label]) => ({
      key,
      label,
      items: visibleTasks
        .filter((task) => bucketOf(task) === key)
        .sort((a, b) => String(a.due_on || '9999-12-31').localeCompare(String(b.due_on || '9999-12-31')) || compareTaskPriority(a, b)),
    }))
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

      {!loading && tasks.length > 0 && (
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

      <div
        className="task-swipe-area"
        onPointerDown={startFilterSwipe}
        onPointerUp={finishFilterSwipe}
        onPointerCancel={() => { swipeOrigin.current = null }}
      >
        <div className="task-filters" role="group" aria-label="Filter tasks">
          {[
            ['open', 'To do', openTasks.length],
            ['all', 'All', tasks.length],
            ['done', 'Completed', doneCount],
          ].map(([value, label, count]) => (
            <button type="button" key={value} className={`task-filter${filter === value ? ' selected' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}<span className="task-filter-count">{count}</span>
            </button>
          ))}
        </div>

        {filter === 'done' && (
          <p className="task-retention-note">
            Completed tasks are automatically deleted 30 days after completion.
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
              {filter === 'done' ? 'No completed tasks yet.' : filter === 'open' && tasks.length > 0 ? 'You’re all caught up.' : 'No tasks yet.'}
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
                  const dateTasks = task.due_on
                    ? tasks.filter((item) => item.due_on === task.due_on && !item.is_done).sort(compareTaskPriority)
                    : []
                  const dateTaskIndex = dateTasks.findIndex((item) => item.id === task.id)
                  return (
                    <li className={`task-card ${bucket}${task.is_done ? ' done' : ''}`} key={task.id}>
                      <div className="task-main">
                        <button
                          type="button"
                          className="task-check"
                          aria-label={task.is_done ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`}
                          aria-pressed={task.is_done}
                          disabled={busyId === task.id}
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
                        {confirmId !== task.id && ((task.due_on && !task.is_done) || mine || task.is_done) && (
                          <div className="task-actions">
                            {task.due_on && !task.is_done && (
                              <div className="task-priority-controls" aria-label={`Priority for ${formatDate(task.due_on)}`}>
                                <button
                                  type="button"
                                  className="icon-action task-move"
                                  aria-label={`Move ${task.title} up in priority`}
                                  title="Move up"
                                  disabled={busyId === task.id || reorderingDate === task.due_on || dateTaskIndex <= 0}
                                  onClick={() => moveTask(task, -1)}
                                >
                                  <Icon><path d="m6 14 6-6 6 6" /></Icon>
                                </button>
                                <button
                                  type="button"
                                  className="icon-action task-move"
                                  aria-label={`Move ${task.title} down in priority`}
                                  title="Move down"
                                  disabled={busyId === task.id || reorderingDate === task.due_on || dateTaskIndex === dateTasks.length - 1}
                                  onClick={() => moveTask(task, 1)}
                                >
                                  <Icon><path d="m6 10 6 6 6-6" /></Icon>
                                </button>
                              </div>
                            )}
                            {mine && !task.is_done && <button type="button" className="icon-action" aria-label={`Edit ${task.title}`} title="Edit task" disabled={busyId === task.id} onClick={() => setEditingTask(task)}>
                              <Icon><path d="m15 5 4 4" /><path d="M4 20h4l11-11a2.8 2.8 0 0 0-4-4L4 16v4Z" /></Icon>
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
      </div>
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