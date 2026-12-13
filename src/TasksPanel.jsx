import { useEffect, useState } from 'react'
import { deleteTask, getTaskCategories, getTasks, updateTask } from './db.js'

const todayISO = () => {
  const date = new Date()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

const formatDate = (date) => {
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(year, month - 1, day))
}

export default function TasksPanel({ user, members, reloadToken }) {
  const [tasks, setTasks] = useState([])
  const [categories, setCategories] = useState([])
  const [filter, setFilter] = useState('open')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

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
        if (active) setError(e.message || 'Could not load reminders')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reloadToken])

  async function toggleTask(task) {
    setBusyId(task.id)
    setError('')
    try {
      const updated = await updateTask(task.id, { is_done: !task.is_done })
      setTasks((current) => current.map((item) => item.id === task.id ? updated : item))
    } catch (e) {
      setError(e.message || 'Could not update reminder')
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
    } catch (e) {
      setError(e.message || 'Could not delete reminder')
    } finally {
      setBusyId('')
    }
  }

  const visibleTasks = tasks.filter((task) =>
    filter === 'all' || (filter === 'open' ? !task.is_done : task.is_done)
  )

  return (
    <section className="tasks-panel" aria-labelledby="tasks-title">
      <header className="tasks-heading">
        <div>
          <h2 id="tasks-title">Reminders</h2>
          <p className="muted">Personal and shared tasks</p>
        </div>
        <span className="pill">{tasks.filter((task) => !task.is_done).length} open</span>
      </header>

      <div className="task-filters" role="group" aria-label="Filter reminders">
        {[
          ['open', 'To do'],
          ['all', 'All'],
          ['done', 'Completed'],
        ].map(([value, label]) => (
          <button type="button" key={value} className={`task-filter${filter === value ? ' selected' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {loading ? (
        <div className="skeleton show sk-md" aria-label="Loading reminders" />
      ) : visibleTasks.length === 0 ? (
        <section className="card task-empty">
          <p className="muted">{filter === 'done' ? 'No completed reminders yet.' : 'No reminders here yet.'}</p>
          {filter !== 'done' && <p className="muted">Use + to add a personal or shared reminder.</p>}
        </section>
      ) : (
        <ul className="task-list">
          {visibleTasks.map((task) => {
            const overdue = !task.is_done && task.due_on && task.due_on < todayISO()
            const creator = members.find((member) => member.id === task.created_by)
            return (
              <li className={`task-card${task.is_done ? ' done' : ''}`} key={task.id}>
                <button
                  type="button"
                  className="task-check"
                  aria-label={task.is_done ? `Mark ${task.title} incomplete` : `Mark ${task.title} complete`}
                  aria-pressed={task.is_done}
                  disabled={busyId === task.id}
                  onClick={() => toggleTask(task)}
                >
                  {task.is_done && <span aria-hidden="true">✓</span>}
                </button>
                <div className="task-copy">
                  <strong>{task.title}</strong>
                  {task.description && <p>{task.description}</p>}
                  <div className="task-meta">
                    <span className="task-tag">{categories.find((category) => category.id === task.category_id)?.name ?? 'Other'}</span>
                    <span className={`task-tag${overdue ? ' overdue' : ''}`}>
                      {task.due_on ? `${overdue ? 'Overdue · ' : 'Due · '}${formatDate(task.due_on)}` : 'No deadline'}
                    </span>
                    <span className="task-tag">{task.visibility === 'shared' ? 'Shared' : 'Personal'}</span>
                  </div>
                  {task.visibility === 'shared' && (
                    <small className="task-creator">{task.created_by === user.id ? 'Added by you' : `Added by ${creator?.name ?? 'a connected person'}`}</small>
                  )}
                </div>
                {task.created_by === user.id && (
                  <button type="button" className="icon-action danger" aria-label={`Delete ${task.title}`} title="Delete reminder" disabled={busyId === task.id} onClick={() => removeTask(task)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="m19 6-1 14H6L5 6" />
                      <path d="M10 11v5M14 11v5" />
                    </svg>
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
