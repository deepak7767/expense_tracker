// Confirmation shown after something is saved. Accepts a string or { title, detail, tone }.
const ICONS = { success: '✓', warning: '!', neutral: '–' }

export default function Toast({ toast }) {
  if (!toast) return null
  const { title, detail, tone = 'success' } = typeof toast === 'string' ? { title: toast } : toast
  return (
    <div className={`toast ${tone}`} role="status">
      <span className="toast-icon" aria-hidden="true">{ICONS[tone]}</span>
      <span className="toast-text">
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
    </div>
  )
}
