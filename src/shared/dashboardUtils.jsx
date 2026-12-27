// Keep category colors distinct and use a neutral fallback beyond the validated palette.
export const CATEGORY_COLORS = [
  { name: 'Teal', value: '#0d9488' },
  { name: 'Violet', value: '#7c3aed' },
  { name: 'Orange', value: '#ea580c' },
  { name: 'Blue', value: '#2563eb' },
  { name: 'Pink', value: '#db2777' },
  { name: 'Green', value: '#65a30d' },
  { name: 'Cyan', value: '#0891b2' },
  { name: 'Amber', value: '#b45309' },
  { name: 'Indigo', value: '#4338ca' },
  { name: 'Lime', value: '#84cc16' },
  { name: 'Coral', value: '#f43f5e' },
  { name: 'Slate', value: '#475569' },
]
const OTHER_COLOR = '#94a3b8'
const CATEGORY_EMOJIS = {
  food: '🍽️', groceries: '🛒', rent: '🏠', transport: '🚗', fuel: '⛽',
  shopping: '🛍️', bills: '💡', utilities: '💡', health: '💊', medical: '💊',
  entertainment: '🎬', travel: '✈️', education: '📚', emi: '🏦', subscriptions: '🔁',
  gifts: '🎁', fitness: '🏋️', dining: '🍕', coffee: '☕', other: '🧾',
}

export const fmt = (n) => {
  const value = Number(n)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export const compactMoney = (n) => {
  const trim = (v) => String(Math.round(v * 10) / 10)
  if (n >= 100000) return `₹${trim(n / 100000)}L`
  if (n >= 1000) return `₹${trim(n / 1000)}k`
  return `₹${Math.round(n)}`
}

export const niceMax = (value) => {
  if (!(value > 0)) return 1
  const exp = 10 ** Math.floor(Math.log10(value))
  const f = value / exp
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp
}

export const categoryColor = (categoryId, categories) => {
  const category = categories.find((item) => item.id === categoryId)
  if (category?.personal_color) return category.personal_color
  const index = categories.findIndex((item) => item.id === categoryId)
  return index >= 0 && index < CATEGORY_COLORS.length ? CATEGORY_COLORS[index].value : OTHER_COLOR
}

export const categoryEmoji = (name = '') => {
  const key = Object.keys(CATEGORY_EMOJIS).find((item) => name.toLowerCase().includes(item))
  return CATEGORY_EMOJIS[key] || '🏷️'
}

export const categoryIcon = (category) => category?.personal_emoji || categoryEmoji(category?.name)

export function BreakdownRow({ label, amount, share, color }) {
  return (
    <li>
      <div className="category-bar-row static">
        <span className="category-bar-label"><span className="category-name">{label}</span></span>
        <span className="category-bar-track">
          <span className="category-bar-fill" style={{ width: `${Math.max(2, share)}%`, backgroundColor: color }} />
        </span>
        <strong><span>{fmt(amount)}</span><small>{Math.round(share)}%</small></strong>
      </div>
    </li>
  )
}

export function EmptyState({ text, onAction }) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="6" width="18" height="13" rx="3" />
        <path d="M3 10h18M16 15h2" />
      </svg>
      <p className="muted">{text}</p>
      {onAction && <button type="button" className="mini" onClick={onAction}>Add an expense</button>}
    </div>
  )
}

export function Progress({ spent, target, label, pace }) {
  const percent = Math.round((spent / target) * 100)
  return (
    <div className="dashboard-goal">
      <div className="dashboard-goal-copy">
        <span>{label}</span>
        <strong className={spent > target ? 'goal-over' : ''}>{fmt(spent)} / {fmt(target)} · {percent}%</strong>
      </div>
      <div className="goal-bar-wrap">
        <div className={`goal-bar${spent > target ? ' over' : percent >= 80 ? ' warn' : ''}`} role="progressbar" aria-valuemin="0" aria-valuemax={target} aria-valuenow={Math.min(spent, target)} aria-label={`${label}: ${fmt(spent)} of ${fmt(target)}`}>
          <span style={{ width: `${Math.min(100, percent)}%` }} />
        </div>
        {pace != null && <span className="goal-pace" style={{ left: `${Math.min(100, pace * 100)}%` }} aria-hidden="true" />}
      </div>
      {pace != null && (
        <span className="goal-pace-note">
          {spent <= target * pace ? 'On pace' : `${fmt(Math.round(spent - target * pace))} above pace`} · {fmt(Math.round(target * pace))} expected by today
        </span>
      )}
    </div>
  )
}

const polar = (angle, radius) => {
  const rad = (angle - 90) * (Math.PI / 180)
  return [100 + radius * Math.cos(rad), 100 + radius * Math.sin(rad)]
}
const arcPath = (from, to, radius) => {
  const [x1, y1] = polar(from, radius)
  const [x2, y2] = polar(to, radius)
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
}

export function CategoryDonut({ rows, total, centerLabel = 'Total spent', selectedIds = [], hoverId, heldId, onSelect, onHover, categories }) {
  const RADIUS = 74
  let cursor = 0
  const slices = rows.map((row) => {
    const sweep = total ? (row.total / total) * 360 : 0
    const start = cursor
    cursor += sweep
    return { row, start, sweep }
  })
  const selected = rows.filter((row) => selectedIds.includes(row.id))
  const hasSelection = selected.length > 0
  // With several categories picked the centre shows their combined total.
  const combined = selected.length > 1
    ? { name: `${selected.length} selected`, total: selected.reduce((sum, row) => sum + row.total, 0) }
    : null
  const active = combined || rows.find((row) => row.id === (hoverId || selected[0]?.id))
  const centerAmount = fmt(active ? active.total : total)
  const centerAmountSize = centerAmount.length > 11 ? ' compact' : centerAmount.length > 8 ? ' small' : ''

  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" role="group" aria-label={`Category spending breakdown totaling ${fmt(total)}`}>
        <circle className="donut-track" cx="100" cy="100" r={RADIUS} />
        {slices.map(({ row, start, sweep }) => {
          const color = categoryColor(row.id, categories)
          const isSelected = selectedIds.includes(row.id)
          const isActive = isSelected || hoverId === row.id
          const isLongPressed = heldId === row.id
          const dimmed = (hasSelection || hoverId) && !isActive
          const pct = Math.round((row.total / total) * 100)
          const props = {
            className: `donut-slice${isSelected ? ' selected' : ''}${isActive ? ' active' : ''}${dimmed ? ' dimmed' : ''}${isLongPressed ? ' long-pressed' : ''}`,
            'data-category-id': row.id,
            stroke: color,
            role: 'button',
            tabIndex: 0,
            'aria-pressed': isSelected,
            'aria-label': `${row.name}: ${fmt(row.total)}, ${pct}%`,
            onClick: () => onSelect(row.id),
            onKeyDown: (e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(row.id) }
            },
            onMouseEnter: () => onHover(row.id),
            onMouseLeave: () => onHover(''),
            onFocus: () => onHover(row.id),
            onBlur: () => onHover(''),
          }
          if (sweep >= 359.9) return <circle key={row.id} cx="100" cy="100" r={RADIUS} {...props} />
          const gap = Math.min(2.4, sweep * 0.3)
          return <path key={row.id} d={arcPath(start + gap / 2, start + sweep - gap / 2, RADIUS)} {...props} />
        })}
      </svg>
      <div className="donut-center" aria-live="polite">
        {active ? (
          <>
            <span className="donut-center-label">{active.name}</span>
            <strong className={`donut-center-amount${centerAmountSize}`}>{centerAmount}</strong>
            <small>{Math.round((active.total / total) * 100)}% of spend</small>
          </>
        ) : (
          <>
            <span className="donut-center-label">{centerLabel}</span>
            <strong className={`donut-center-amount${centerAmountSize}`}>{centerAmount}</strong>
            <small>{rows.length} {rows.length === 1 ? 'category' : 'categories'}</small>
          </>
        )}
      </div>
    </div>
  )
}
