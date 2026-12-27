import { useState } from 'react'
import { fmt, compactMoney } from '../shared/dashboardUtils.jsx'
import { tick } from '../shared/motion.js'
import './BankBreakdown.css'

const SHADES = [100, 76, 58, 44, 32, 22].map((mix) => `color-mix(in srgb, var(--brand) ${mix}%, var(--card))`)
const RADIUS = 46
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

function sumBy(rows, key) {
  const totals = new Map()
  for (const row of rows) totals.set(row[key] || '', (totals.get(row[key] || '') || 0) + Number(row.total))
  return [...totals].sort((a, b) => b[1] - a[1])
}

// Spending by bank: tap a slice or a row to see what went out of that account.
export default function BankBreakdown({ expenses, lookups, name, onShowHistory }) {
  const [selectedId, setSelectedId] = useState(null)
  const sorted = sumBy(expenses, 'bank_id').map(([id, total]) => ({ id, total, name: id ? name(lookups.banks, id) : 'No bank', ids: [id] }))
  if (!sorted.some((row) => row.id)) return null
  const rows = sorted.length > 6
    ? [...sorted.slice(0, 5), { id: 'others', name: 'Others', ids: sorted.slice(5).map((row) => row.id), total: sorted.slice(5).reduce((sum, row) => sum + row.total, 0) }]
    : sorted
  const total = rows.reduce((sum, row) => sum + row.total, 0)
  const selected = rows.find((row) => row.id === selectedId)
  const inSelected = selected ? expenses.filter((row) => selected.ids.includes(row.bank_id || '')) : []
  const count = inSelected.reduce((sum, row) => sum + Number(row.expense_count), 0)
  const parts = selected?.id === 'others'
    ? sorted.slice(5).map((row) => [row.name, row.total])
    : sumBy(inSelected, 'category_id').slice(0, 3).map(([id, value]) => [name(lookups.categories, id), value])
  const pick = (id) => { tick(); setSelectedId((current) => (current === id ? null : id)) }
  let offset = 0

  return (
    <section className="card dashboard-card">
      <div className="dashboard-card-heading">
        <h2>Spending by bank</h2>
        <p className="muted">Tap a bank to look inside</p>
      </div>

      <div className={`bank-donut${selected ? ' has-selection' : ''}`}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {rows.map((row, index) => {
            const length = (row.total / total) * CIRCUMFERENCE
            const start = offset
            offset += length
            return (
              <circle
                key={row.id} cx="60" cy="60" r={RADIUS} className={row.id === selectedId ? 'on' : ''} onClick={() => pick(row.id)}
                style={{ stroke: SHADES[index], strokeDasharray: `${Math.max(1, length - (rows.length > 1 ? 1.5 : 0))} ${CIRCUMFERENCE}`, strokeDashoffset: -start }}
              />
            )
          })}
        </svg>
        <span className="bank-centre" key={selectedId ?? 'all'}>
          <small>{selected ? selected.name : 'Total'}</small>
          <strong>{compactMoney(selected ? selected.total : total)}</strong>
          {selected && <small>{Math.round((selected.total / total) * 100)}%</small>}
        </span>
      </div>

      <ul className="bank-legend">
        {rows.map((row, index) => (
          <li key={row.id}>
            <button type="button" className={row.id === selectedId ? 'on' : ''} aria-pressed={row.id === selectedId} onClick={() => pick(row.id)}>
              <i style={{ background: SHADES[index] }} />
              <span>{row.name}</span>
              <strong>{fmt(row.total)}</strong>
              <small>{Math.round((row.total / total) * 100)}%</small>
            </button>
          </li>
        ))}
      </ul>

      {selected && (
        <div className="bank-detail" key={selected.id}>
          <p className="muted">{count} {count === 1 ? 'expense' : 'expenses'} · average {fmt(count ? Math.round(selected.total / count) : 0)}</p>
          <ul>
            {parts.map(([label, value]) => (
              <li key={label}>
                <span>{label}</span><strong>{fmt(value)}</strong>
                <i><b style={{ width: `${(value / selected.total) * 100}%` }} /></i>
              </li>
            ))}
          </ul>
          {selected.id && selected.id !== 'others' && (
            <button type="button" className="mini" onClick={() => onShowHistory(selected.id)}>View transactions</button>
          )}
        </div>
      )}
    </section>
  )
}
