import { useEffect, useRef, useState } from 'react'
import { categoryColor, categoryIcon, compactMoney, fmt, niceMax } from '../shared/dashboardUtils.jsx'
import { tick } from '../shared/motion.js'

export default function DailyChart({
  chartDays,
  dailyTotals,
  dailyCategoryTotals,
  maxDailyTotal,
  dailyAverage,
  filteredExpensesCount,
  startDate,
  endDate,
  today,
  dateLabel,
  categoryFilter,
  lookups,
  name,
  onSelectDate,
}) {
  const [selectedDay, setSelectedDay] = useState(null)
  const chartScrollRef = useRef(null)
  const gridMax = niceMax(maxDailyTotal)
  const showEveryLabel = chartDays.length <= 16
  const showDayLabel = (date, index) => showEveryLabel || date === today || index === 0 || (Number(date.slice(8, 10)) % 5 === 0 && chartDays.length - 1 - index >= 2)

  useEffect(() => {
    const element = chartScrollRef.current
    if (element) element.scrollLeft = element.scrollWidth
  }, [chartDays.length, endDate, filteredExpensesCount])

  function showDailyBreakdown(event, date) {
    tick()
    if (selectedDay?.date === date) {
      setSelectedDay(null)
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const x = bounds.left + bounds.width / 2
    const y = bounds.top + bounds.height / 2
    const width = Math.min(190, window.innerWidth - 24)
    const rightSpace = window.innerWidth - x - 8
    const leftSpace = x - 8
    let left
    if (rightSpace >= width) left = x + 8
    else if (leftSpace >= width) left = x - width - 8
    else left = Math.max(12, Math.min(x - width / 2, window.innerWidth - width - 12))

    const height = Math.min(220, window.innerHeight - 16)
    const top = Math.max(8, Math.min(y - height / 2, window.innerHeight - height - 8))
    setSelectedDay({ date, left, top, width })
  }

  return (
    <>
      <div className="daily-chart-scroll" ref={chartScrollRef} role="region" aria-label="Daily expense chart" tabIndex="0" onScroll={() => setSelectedDay(null)}>
        <div className="daily-chart" style={{ minWidth: `${chartDays.length * 10}px` }}>
          {[0.5, 1].map((fraction) => (
            <div className="daily-grid" key={fraction} style={{ bottom: `${17 + fraction * 126}px` }} aria-hidden="true">
              <span>{compactMoney(gridMax * fraction)}</span>
            </div>
          ))}
          {chartDays.length >= 3 && dailyAverage > 0 && (
            <div className={`daily-avg${Math.abs(dailyAverage / gridMax - 0.5) < 0.12 || Math.abs(dailyAverage / gridMax - 1) < 0.12 ? ' right' : ''}`} style={{ bottom: `${17 + Math.min(1, dailyAverage / gridMax) * 126}px` }} aria-hidden="true">
              <span>avg {compactMoney(dailyAverage)}</span>
            </div>
          )}
          {chartDays.map((date, index) => {
            const total = dailyTotals.get(date) || 0
            const height = maxDailyTotal ? Math.max(total ? 5 : 2, (total / gridMax) * 126) : 2
            const categoryTotalsForDay = dailyCategoryTotals.get(date) || new Map()
            const selected = selectedDay?.date === date
            return (
              <button
                type="button"
                className={`daily-column${selected ? ' selected' : ''}`}
                key={date}
                aria-label={`${dateLabel(date)}, ${fmt(total)} total. Click to view category breakdown`}
                aria-pressed={selected}
                aria-controls={selected ? 'daily-day-popover' : undefined}
                onClick={(event) => showDailyBreakdown(event, date)}
              >
                <span className="daily-value">{total > 0 ? fmt(total) : ''}</span>
                <span className="daily-bar-track">
                  <span className={`daily-bar${total ? '' : ' empty'}`} style={{ height: `${height}px` }}>
                    {[...categoryTotalsForDay.entries()].map(([categoryId, amount]) => (
                      <span
                        key={categoryId}
                        className="daily-bar-segment"
                        style={{
                          height: `${total ? (amount / total) * height : 0}px`,
                          backgroundColor: categoryColor(categoryId, lookups.categories),
                        }}
                        title={`${name(lookups.categories, categoryId)}: ${fmt(amount)}`}
                      />
                    ))}
                  </span>
                </span>
                <span className={`daily-label${date === today ? ' today' : ''}`}>{showDayLabel(date, index) ? date.slice(8, 10) : ''}</span>
              </button>
            )
          })}
        </div>
      </div>
      {selectedDay && (() => {
        const breakdown = [...(dailyCategoryTotals.get(selectedDay.date) || new Map()).entries()]
          .sort((a, b) => b[1] - a[1])
        return (
          <div
            className="daily-day-popover"
            id="daily-day-popover"
            role="dialog"
            aria-label={`Category breakdown for ${dateLabel(selectedDay.date)}`}
            style={{ left: `${selectedDay.left}px`, top: `${selectedDay.top}px`, width: `${selectedDay.width}px` }}
          >
            <div className="daily-day-popover-heading">
              <strong>{dateLabel(selectedDay.date)}</strong>
              <button type="button" className="daily-day-popover-close" onClick={() => setSelectedDay(null)} aria-label="Close breakdown">×</button>
            </div>
            <strong className="daily-day-total">{fmt(dailyTotals.get(selectedDay.date) || 0)} total</strong>
            {breakdown.length ? (
              <ul>
                {breakdown.map(([categoryId, amount]) => (
                  <li key={categoryId}>
                    <i style={{ backgroundColor: categoryColor(categoryId, lookups.categories) }} />
                    <span aria-hidden="true">{categoryIcon(lookups.categories.find((category) => category.id === categoryId))}</span>
                    <span>{name(lookups.categories, categoryId)}</span>
                    <strong>{fmt(amount)}</strong>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">No spending recorded.</p>}
            <button type="button" className="daily-day-history" onClick={() => {
              const { date } = selectedDay
              setSelectedDay(null)
              onSelectDate(date)
            }}>
              View entries in History
            </button>
          </div>
        )
      })()}
      {categoryFilter ? (
        <div className="daily-chart-legend">
          <span><i style={{ backgroundColor: categoryColor(categoryFilter, lookups.categories) }} />{categoryIcon(lookups.categories.find((category) => category.id === categoryFilter))}{name(lookups.categories, categoryFilter)}</span>
        </div>
      ) : (
        <div className="daily-chart-legend" aria-label="Chart category colors">
          {lookups.categories
            .filter((category) => [...dailyCategoryTotals.values()].some((totals) => totals.has(category.id)))
            .map((category) => (
              <span key={category.id}>
                <i style={{ backgroundColor: categoryColor(category.id, lookups.categories) }} />
                {categoryIcon(category)}
                {category.name}
              </span>
            ))}
        </div>
      )}
      <div className="daily-chart-caption">
        <span>{dateLabel(startDate)}</span>
        <span>{dateLabel(endDate)}</span>
      </div>
    </>
  )
}
