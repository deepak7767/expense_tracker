import { useEffect, useRef, useState } from 'react'
import './TimePickerSheet.css'

const pad = (value) => String(value).padStart(2, '0')

export default function TimePickerSheet({ open, value, onChange, onClose }) {
  const [hour, setHour] = useState(value ? Number(value.slice(0, 2)) : 9)
  const [minute, setMinute] = useState(value ? Number(value.slice(3, 5)) : 0)
  const hourRefs = useRef([])
  const minuteRefs = useRef([])
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    setHour(value ? Number(value.slice(0, 2)) : 9)
    setMinute(value ? Number(value.slice(3, 5)) : 0)
    document.body.style.overflow = 'hidden'
    const handleKey = (event) => event.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, value])

  useEffect(() => {
    if (!open) return
    hourRefs.current[hour]?.scrollIntoView({ block: 'center' })
    minuteRefs.current[minute]?.scrollIntoView({ block: 'center' })
  }, [open, hour, minute])

  if (!open) return null

  return (
    <div className="time-picker-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="time-picker-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Choose time"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="time-picker-grab" aria-hidden="true" />
        <header className="time-picker-head">
          <strong>Choose time</strong>
          <output aria-live="polite">{pad(hour)}:{pad(minute)}</output>
        </header>
        <div className="time-picker-columns">
          <section aria-label="Hour">
            <h3>Hour</h3>
            <div className="time-picker-list">
              {Array.from({ length: 24 }, (_, item) => (
                <button
                  type="button"
                  key={item}
                  ref={(element) => { hourRefs.current[item] = element }}
                  className={hour === item ? 'selected' : ''}
                  aria-pressed={hour === item}
                  onClick={() => setHour(item)}
                >
                  {pad(item)}
                </button>
              ))}
            </div>
          </section>
          <section aria-label="Minute">
            <h3>Minute</h3>
            <div className="time-picker-list">
              {Array.from({ length: 60 }, (_, item) => (
                <button
                  type="button"
                  key={item}
                  ref={(element) => { minuteRefs.current[item] = element }}
                  className={minute === item ? 'selected' : ''}
                  aria-pressed={minute === item}
                  onClick={() => setMinute(item)}
                >
                  {pad(item)}
                </button>
              ))}
            </div>
          </section>
        </div>
        <div className="time-picker-actions">
          <button type="button" className="time-picker-clear" onClick={() => { onChange(''); onClose() }}>No time</button>
          <button type="button" className="time-picker-done" onClick={() => { onChange(`${pad(hour)}:${pad(minute)}`); onClose() }}>Done</button>
        </div>
      </section>
    </div>
  )
}
