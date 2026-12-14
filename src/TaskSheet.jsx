import { useEffect, useState } from 'react'
import { addLookup, addTask, getTaskCategories, updateTask } from './db.js'

const isoDate = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const offsetDate = (days) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return isoDate(date)
}
const shortDate = (value) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(year, month - 1, day))
}

export default function TaskSheet({ task, user, members = [], onClose, onSaved }) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [dueOn, setDueOn] = useState(task?.due_on ?? '')
  const [dueTime, setDueTime] = useState(task?.due_time?.slice(0, 5) ?? '')
  const [showDate, setShowDate] = useState(Boolean(task?.due_on))
  const [category, setCategory] = useState(task?.category_id ?? '')
  const [visibility, setVisibility] = useState(task?.visibility ?? 'personal')
  const [assigneeId, setAssigneeId] = useState(task?.assignee_id ?? user?.id ?? '')
  const [categories, setCategories] = useState([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoryDraft, setCategoryDraft] = useState('')
  const [addingCategory, setAddingCategory] = useState(false)
  const [savingCategory, setSavingCategory] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getTaskCategories()
      .then((rows) => {
        if (!active) return
        setCategories(rows)
        if (!task?.category_id && rows.length) setCategory(rows[0].id)
      })
      .catch((e) => {
        if (active) setError(e.message || 'Could not load task categories')
      })
      .finally(() => {
        if (active) setCategoriesLoading(false)
      })
    return () => { active = false }
  }, [])

  async function saveCategory() {
    const name = categoryDraft.trim()
    if (!name) return
    setSavingCategory(true)
    setError('')
    try {
      const row = await addLookup('task_categories', name)
      setCategories((current) => current.some((item) => item.id === row.id) ? current : [...current, row].sort((a, b) => a.name.localeCompare(b.name)))
      setCategory(row.id)
      setCategoryDraft('')
      setAddingCategory(false)
    } catch (e) {
      setError(e.message || 'Could not add category')
    } finally {
      setSavingCategory(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setError('Enter a task')
      return
    }
    if (!category) {
      setError('Choose a category')
      return
    }
    if (visibility === 'personal' && assigneeId && assigneeId !== user?.id) {
      setError('Personal tasks can only be assigned to you')
      return
    }
    setSaving(true)
    setError('')
    try {
      const values = {
        title: cleanTitle,
        description: description.trim() || null,
        category_id: category,
        due_on: dueOn || null,
        due_time: dueOn ? dueTime || null : null,
        visibility,
        assignee_id: assigneeId || null,
      }
      const savedTask = task ? await updateTask(task.id, values) : await addTask(values)
      onSaved(savedTask)
    } catch (e) {
      setError(e.message || 'Could not save task')
      setSaving(false)
    }
  }

  return (
    <div className="backdrop edit-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="grab" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{task ? 'Edit task' : 'Add task'}</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <label className="field">
          <span>Task</span>
          <input className="task-title-input" autoFocus value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="What needs to be done?" required />
        </label>

        <div className="field">
          <span>Category</span>
          {categoriesLoading ? (
            <p className="muted">Loading categories…</p>
          ) : (
            <div className="chips" role="group" aria-label="Task category">
              {categories.map((item) => (
                <button type="button" key={item.id} className={`chip pick${category === item.id ? ' on' : ''}`} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>
                  {item.name}
                </button>
              ))}
              <button type="button" className="chip pick add-chip" onClick={() => setAddingCategory(true)}>+ New</button>
            </div>
          )}
          {addingCategory && (
            <div className="inline">
              <input autoFocus value={categoryDraft} maxLength={80} onChange={(event) => setCategoryDraft(event.target.value)} placeholder="New category" onKeyDown={(event) => event.key === 'Enter' && (event.preventDefault(), saveCategory())} />
              <button type="button" className="mini" disabled={savingCategory || !categoryDraft.trim()} onClick={saveCategory}>Save</button>
              <button type="button" className="mini ghost" disabled={savingCategory} onClick={() => { setAddingCategory(false); setCategoryDraft('') }}>Cancel</button>
            </div>
          )}
        </div>

        <div className="field">
          <span>Deadline</span>
          <div className="chips" role="group" aria-label="Deadline">
            {[
              ['No deadline', ''],
              ['Today', offsetDate(0)],
              ['Tomorrow', offsetDate(1)],
              ['Next week', offsetDate(7)],
            ].map(([label, value]) => (
              <button type="button" key={label} className={`chip pick${dueOn === value && !showDate ? ' on' : ''}`} aria-pressed={dueOn === value && !showDate} onClick={() => { setDueOn(value); setDueTime(value ? dueTime : ''); setShowDate(false) }}>
                {label}
              </button>
            ))}
            <button type="button" className={`chip pick${showDate ? ' on' : ''}`} aria-pressed={showDate} onClick={() => { setShowDate(true); if (!dueOn) setDueOn(offsetDate(0)) }}>
              {showDate && dueOn ? shortDate(dueOn) : 'Pick date'}
            </button>
          </div>
          {showDate && <input type="date" aria-label="Deadline date" value={dueOn} min={task ? undefined : offsetDate(0)} onChange={(event) => setDueOn(event.target.value)} />}
          {dueOn && (
            <label className="field">
              <span>Time (optional)</span>
              <input type="time" aria-label="Task time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} />
            </label>
          )}
        </div>

        <div className="field">
          <span>Task visibility</span>
          <div className="segmented" role="group" aria-label="Task visibility">
            <button type="button" className={visibility === 'personal' ? 'on' : ''} aria-pressed={visibility === 'personal'} onClick={() => { setVisibility('personal'); setAssigneeId(user?.id ?? '') }}>Personal</button>
            <button type="button" className={visibility === 'shared' ? 'on' : ''} aria-pressed={visibility === 'shared'} onClick={() => setVisibility('shared')}>Shared</button>
          </div>
          <small className="muted">{visibility === 'shared' ? 'Visible to all your connected people.' : 'Only visible to you.'}</small>
        </div>

        <div className="field">
          <span>Assign to</span>
          <div className="chips" role="group" aria-label="Task assignee">
            {(visibility === 'shared' ? members : members.filter((member) => member.id === user?.id)).map((member) => (
              <button
                type="button"
                key={member.id}
                className={`chip pick${assigneeId === member.id ? ' on' : ''}`}
                aria-pressed={assigneeId === member.id}
                onClick={() => setAssigneeId(member.id)}
              >
                {member.id === user?.id ? 'Me' : member.name}
              </button>
            ))}
            {visibility === 'shared' && (
              <button type="button" className={`chip pick${!assigneeId ? ' on' : ''}`} aria-pressed={!assigneeId} onClick={() => setAssigneeId('')}>Unassigned</button>
            )}
          </div>
          <small className="muted">{visibility === 'shared' ? 'Choose from people connected to you.' : 'Personal tasks are assigned to you.'}</small>
        </div>

        <label className="field">
          <span>Notes (optional)</span>
          <input value={description} maxLength={500} onChange={(event) => setDescription(event.target.value)} placeholder="Add a few details" />
        </label>

        {error && <p className="error" role="alert">{error}</p>}
        <div className="save-bar">
          <button className="save" disabled={saving || categoriesLoading || !category || !title.trim()}>
            {saving ? 'Saving…' : task ? 'Save changes' : 'Save task'}
          </button>
        </div>
      </form>
    </div>
  )
}