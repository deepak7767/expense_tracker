import { useEffect, useMemo, useState } from 'react'
import './DatePickerSheet.css'

const parseISO = (value) => {
  if (!value) return new Date()
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const toISO = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

const monthTitle = (date) => new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
}).format(date)

export default function DatePickerSheet({
  open,
  value,
  onChange,
  onClose,
  min,
  max,
  title = 'Choose date',
}) {
  const [month, setMonth] = useState(() => parseISO(value))

  useEffect(() => {
    if (open) setMonth(parseISO(value))
  }, [open, value])

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const handleKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  const days = useMemo(() => {
    const year = month.getFullYear()
    const current = month.getMonth()
    const start = new Date(year, current, 1)
    const mondayOffset = (start.getDay() + 6) % 7
    start.setDate(start.getDate() - mondayOffset)
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      return date
    })
  }, [month])

  if (!open) return null

  const selected = value ? toISO(parseISO(value)) : ''
  const minISO = min || ''
  const maxISO = max || ''
  const moveMonth = (amount) => {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1))
  }

  return (
    <div className="date-picker-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="date-picker-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="date-picker-grab" aria-hidden="true" />
        <header className="date-picker-head">
          <button type="button" onClick={() => moveMonth(-1)} aria-label="Previous month">‹</button>
          <strong key={`${month.getFullYear()}-${month.getMonth()}`}>{monthTitle(month)}</strong>
          <button type="button" onClick={() => moveMonth(1)} aria-label="Next month">›</button>
        </header>
        <div className="date-picker-weekdays" aria-hidden="true">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => <span key={index}>{label}</span>)}
        </div>
        <div className="date-picker-grid" key={`${month.getFullYear()}-${month.getMonth()}-grid`}>
          {days.map((date) => {
            const iso = toISO(date)
            const outside = date.getMonth() !== month.getMonth()
            const disabled = (minISO && iso < minISO) || (maxISO && iso > maxISO)
            return (
              <button
                type="button"
                key={iso}
                className={`${outside ? 'outside ' : ''}${selected === iso ? 'selected ' : ''}${iso === toISO(new Date()) ? 'today' : ''}`}
                disabled={disabled}
                aria-label={new Intl.DateTimeFormat('en-IN', { dateStyle: 'full' }).format(date)}
                aria-selected={selected === iso}
                onClick={() => {
                  onChange(iso)
                  onClose()
                }}
              >
                {date.getDate()}
              </button>
            )
          })}
        </div>
        <button type="button" className="date-picker-cancel" onClick={onClose}>Cancel</button>
      </section>
    </div>
  )
}
