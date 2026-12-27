import { useEffect, useState } from 'react'
import { addLookup, addTask, getTaskCategories, updateLookup, updateTask } from '../shared/db.js'
import DatePickerSheet from '../shared/DatePickerSheet.jsx'
import LongPressButton from '../shared/LongPressButton.jsx'
import NotesEditor from '../shared/NotesEditor.jsx'
import TimePickerSheet from '../shared/TimePickerSheet.jsx'
import './TaskSheet.css'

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
const initials = (value) => (value || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()

export default function TaskSheet({ task, user, members = [], onClose, onSaved }) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [showNotes, setShowNotes] = useState(false)
  const [dueOn, setDueOn] = useState(task?.due_on ?? '')
  const [dueTime, setDueTime] = useState(task?.due_time?.slice(0, 5) ?? '')
  const [showDate, setShowDate] = useState(Boolean(task?.due_on))
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [timePickerOpen, setTimePickerOpen] = useState(false)
  const [category, setCategory] = useState(task?.category_id ?? '')
  const [visibility, setVisibility] = useState(task?.visibility ?? 'personal')
  const [assigneeId, setAssigneeId] = useState(task?.assignee_id ?? user?.id ?? '')
  const [categories, setCategories] = useState([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoryDraft, setCategoryDraft] = useState('')
  const [addingCategory, setAddingCategory] = useState(false)
  const [editingCategoryId, setEditingCategoryId] = useState('')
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

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  async function saveCategory() {
    const name = categoryDraft.trim()
    if (!name || savingCategory) return
    setSavingCategory(true)
    setError('')
    try {
      const row = await addLookup('task_categories', name)
      setCategories((current) => current.some((item) => item.id === row.id)
        ? current
        : [...current, row].sort((a, b) => a.name.localeCompare(b.name)))
      setCategory(row.id)
      setCategoryDraft('')
      setAddingCategory(false)
    } catch (e) {
      setError(e.message || 'Could not add category')
    } finally {
      setSavingCategory(false)
    }
  }

  function startRenameCategory(item) {
    setEditingCategoryId(item.id)
    setCategoryDraft(item.name)
    setAddingCategory(false)
  }

  async function renameCategory(item) {
    const name = categoryDraft.trim()
    if (!name || savingCategory) return
    setSavingCategory(true)
    setError('')
    try {
      const row = await updateLookup('task_categories', item.id, name)
      setCategories((current) => current.map((categoryItem) => categoryItem.id === row.id ? row : categoryItem)
        .sort((a, b) => a.name.localeCompare(b.name)))
      setCategoryDraft('')
      setEditingCategoryId('')
    } catch (e) {
      setError(e.message || 'Could not rename category')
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

  const deadlineOptions = [
    ['No deadline', ''],
    ['Today', offsetDate(0)],
    ['Tomorrow', offsetDate(1)],
    ['Next week', offsetDate(7)],
  ]

  return (
    <div className="tx-overlay" onClick={onClose}>
      <form className="tx-sheet" role="dialog" aria-modal="true" aria-labelledby="tx-title" onClick={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="tx-grab" aria-hidden="true" />
        <header className="tx-head">
          <div className="tx-head-main">
            <div>
              <span className="tx-eyebrow">{task ? 'Keep things on track' : "Plan what's next"}</span>
              <h2 id="tx-title">{task ? 'Edit task' : 'Add task'}</h2>
            </div>
            <button type="button" className="tx-note-toggle" aria-expanded={showNotes} aria-controls="tx-note-field" onClick={() => setShowNotes((shown) => !shown)}>
              {showNotes ? 'Hide notes' : '＋ Notes'}
            </button>
          </div>
          <button type="button" className="tx-close" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="tx-body">
          <label className="tx-title-field">
            <span className="tx-title-icon" aria-hidden="true">✓</span>
            <input
              value={title}
              maxLength={160}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="What needs to be done?"
              aria-label="Task"
              required
            />
          </label>

          {showNotes && (
            <section className="tx-section tx-description" id="tx-note-field">
              <div className="tx-section-head">
                <h3>Notes</h3>
                <span>Optional</span>
              </div>
              <NotesEditor
                value={description}
                maxLength={500}
                onChange={setDescription}
                placeholder="Add a few details"
                ariaLabel="Task notes"
              />
            </section>
          )}

          <section className="tx-section">
            <div className="tx-section-head">
              <h3>Category</h3>
              <span>Pick one</span>
            </div>
            {categoriesLoading ? (
              <p className="tx-muted">Loading categories…</p>
            ) : (
              <div className="tx-chips" role="group" aria-label="Task category">
                {categories.map((item) => editingCategoryId === item.id ? (
                  <div className="tx-new-category" key={item.id}>
                    <input autoFocus value={categoryDraft} maxLength={80} aria-label="Rename task category"
                      onChange={(event) => setCategoryDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') { event.preventDefault(); renameCategory(item) }
                        if (event.key === 'Escape') { setEditingCategoryId(''); setCategoryDraft('') }
                      }}
                    />
                    <button type="button" className="tx-inline-button" disabled={savingCategory || !categoryDraft.trim()} onClick={() => renameCategory(item)}>Save</button>
                    <button type="button" className="tx-inline-button muted" disabled={savingCategory} onClick={() => { setEditingCategoryId(''); setCategoryDraft('') }}>Cancel</button>
                  </div>
                ) : (
                  <LongPressButton
                    key={item.id}
                    className={`tx-chip${category === item.id ? ' on' : ''}`}
                    aria-pressed={category === item.id}
                    title={item.owner_id === user?.id ? `Select ${item.name}; long press or press F2 to rename` : `Select ${item.name}`}
                    onClick={() => setCategory(item.id)}
                    onLongPress={item.owner_id === user?.id ? () => startRenameCategory(item) : undefined}
                  >
                    {item.name}
                  </LongPressButton>
                ))}
                {!addingCategory && (
                  <button type="button" className="tx-chip tx-add" onClick={() => setAddingCategory(true)}>＋ New</button>
                )}
              </div>
            )}
            {addingCategory && (
              <div className="tx-new-category">
                <input
                  autoFocus
                  value={categoryDraft}
                  maxLength={80}
                  onChange={(event) => setCategoryDraft(event.target.value)}
                  placeholder="New category"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      saveCategory()
                    }
                    if (event.key === 'Escape') {
                      setAddingCategory(false)
                      setCategoryDraft('')
                    }
                  }}
                />
                <button type="button" className="tx-inline-button" disabled={savingCategory || !categoryDraft.trim()} onClick={saveCategory}>Save</button>
                <button type="button" className="tx-inline-button muted" disabled={savingCategory} onClick={() => { setAddingCategory(false); setCategoryDraft('') }}>Cancel</button>
              </div>
            )}
          </section>

          <section className="tx-section">
            <div className="tx-section-head">
              <h3>Deadline</h3>
              <span>{dueOn ? 'Optional time' : 'No rush'}</span>
            </div>
            <div className="tx-deadline-chips" role="group" aria-label="Deadline">
              {deadlineOptions.map(([label, value]) => (
                <button
                  type="button"
                  key={label}
                  className={`tx-chip${dueOn === value && !showDate ? ' on' : ''}`}
                  aria-pressed={dueOn === value && !showDate}
                  onClick={() => { setDueOn(value); setDueTime(value ? dueTime : ''); setShowDate(false) }}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`tx-chip${showDate ? ' on' : ''}`}
                aria-pressed={showDate}
                onClick={() => { setShowDate(true); if (!dueOn) setDueOn(offsetDate(0)) }}
              >
                {showDate && dueOn ? shortDate(dueOn) : '📅 Pick date'}
              </button>
            </div>
            {showDate && (
              <>
                <button type="button" className="tx-input tx-date-button" onClick={() => setDatePickerOpen(true)}>
                  {dueOn ? shortDate(dueOn) : 'Choose deadline'}
                </button>
                <DatePickerSheet
                  open={datePickerOpen}
                  value={dueOn}
                  min={task ? undefined : offsetDate(0)}
                  title="Choose deadline date"
                  onChange={setDueOn}
                  onClose={() => setDatePickerOpen(false)}
                />
              </>
            )}
            {dueOn && (
              <label className="tx-time-field">
                <span>Time</span>
                <button type="button" className="tx-input tx-time-button" aria-label="Task time" onClick={() => setTimePickerOpen(true)}>
                  {dueTime || 'Choose time'}
                </button>
                <TimePickerSheet
                  open={timePickerOpen}
                  value={dueTime}
                  onChange={setDueTime}
                  onClose={() => setTimePickerOpen(false)}
                />
              </label>
            )}
          </section>

          <section className="tx-section">
            <div className="tx-section-head">
              <h3>Visibility</h3>
              <span>{visibility === 'shared' ? 'For your group' : 'Just for you'}</span>
            </div>
            <div className="tx-visibility" role="group" aria-label="Task visibility">
              <button type="button" className={visibility === 'personal' ? 'on' : ''} aria-pressed={visibility === 'personal'} onClick={() => { setVisibility('personal'); setAssigneeId(user?.id ?? '') }}>
                <span aria-hidden="true">◉</span> Personal
              </button>
              <button type="button" className={visibility === 'shared' ? 'on' : ''} aria-pressed={visibility === 'shared'} onClick={() => setVisibility('shared')}>
                <span aria-hidden="true">◎</span> Shared
              </button>
            </div>
          </section>

          <section className="tx-section">
            <div className="tx-section-head">
              <h3>Assign to</h3>
              <span>{visibility === 'shared' ? 'Choose a person' : 'Assigned to you'}</span>
            </div>
            <div className="tx-assignees" role="group" aria-label="Task assignee">
              {(visibility === 'shared' ? members : members.filter((member) => member.id === user?.id)).map((member) => (
                <button
                  type="button"
                  key={member.id}
                  className={`tx-assignee${assigneeId === member.id ? ' on' : ''}`}
                  aria-pressed={assigneeId === member.id}
                  onClick={() => setAssigneeId(member.id)}
                >
                  <span className="tx-avatar">{member.id === user?.id ? 'Me' : initials(member.name)}</span>
                  {member.id === user?.id ? 'Me' : member.name}
                </button>
              ))}
              {visibility === 'shared' && (
                <button type="button" className={`tx-assignee${!assigneeId ? ' on' : ''}`} aria-pressed={!assigneeId} onClick={() => setAssigneeId('')}>
                  <span className="tx-avatar">—</span>Unassigned
                </button>
              )}
            </div>
          </section>

        </div>

        <footer className="tx-foot">
          {error && <div className="tx-error" role="alert">{error}</div>}
          <button className="tx-save" disabled={saving || categoriesLoading || !category || !title.trim()}>
            {saving ? 'Saving…' : task ? 'Save changes' : 'Add task'}
          </button>
        </footer>
      </form>
    </div>
  )
}
