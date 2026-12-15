import { useEffect, useRef, useState } from 'react'
import { categoryColor, CategoryDonut, EmptyState, fmt, Progress } from './dashboardUtils.jsx'

export default function Overview({
  period,
  today,
  startDate,
  endDate,
  customStart,
  customEnd,
  setPeriod,
  setCustomStart,
  setCustomEnd,
  dateLabel,
  filteredExpenses,
  hasPeriodComparison,
  periodChange,
  showMonthDelta,
  monthDelta,
  prevTotal,
  compareLabel,
  onShowGoals,
  onShowHistory,
  showCategoryGoals,
  setShowCategoryGoals,
  hasCategoryGoals,
  categoryGoalRows,
  categoryPieRows,
  categoryChartTotal,
  categoryFilter,
  setCategoryFilter,
  hoverCategory,
  setHoverCategory,
  lookups,
  trendFor,
  goalSpent,
  goalLabel,
  heroGoal,
  paceFraction,
  onAddExpense,
}) {
  const colorFor = (id) => categoryColor(id, lookups.categories)
  const [historyPromptCategoryId, setHistoryPromptCategoryId] = useState('')
  const categoryHoldTimer = useRef(null)
  const categoryHoldOrigin = useRef(null)
  const longPressTriggered = useRef(false)
  const historyPromptCategory = lookups.categories.find((category) => category.id === historyPromptCategoryId)

  useEffect(() => () => window.clearTimeout(categoryHoldTimer.current), [])

  const startCategoryHold = (event) => {
    if (event.pointerType !== 'touch') return
    const categoryId = event.target.closest('[data-category-id]')?.dataset.categoryId
    if (!categoryId) return
    window.clearTimeout(categoryHoldTimer.current)
    longPressTriggered.current = false
    categoryHoldOrigin.current = { x: event.clientX, y: event.clientY }
    categoryHoldTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true
      setHistoryPromptCategoryId(categoryId)
    }, 550)
  }
  const cancelCategoryHold = () => {
    window.clearTimeout(categoryHoldTimer.current)
    categoryHoldOrigin.current = null
  }
  const moveCategoryHold = (event) => {
    const origin = categoryHoldOrigin.current
    if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) cancelCategoryHold()
  }
  const toggleCategoryFilter = (id) => {
    if (longPressTriggered.current) {
      longPressTriggered.current = false
      return
    }
    const clearing = categoryFilter === id
    setCategoryFilter((current) => current === id ? '' : id)
    if (clearing) setHoverCategory('')
  }

  return (
    <section className="card overview-card">
      <div className="overview-head">
        <div className="overview-title">
          <h2 className="overview-heading">{period === 'month' ? 'This month' : `${dateLabel(startDate)} – ${dateLabel(endDate)}`}</h2>
          <div className="hero-meta">
            {hasPeriodComparison && (
              <span className={`delta${periodChange > 0 ? ' up' : periodChange < 0 ? ' down' : ''}`}>
                {periodChange > 0 ? '▲' : periodChange < 0 ? '▼' : '•'}{' '}
                {showMonthDelta ? `${Math.abs(monthDelta)}%` : prevTotal === 0 ? 'New' : fmt(Math.abs(periodChange))} {compareLabel}
              </span>
            )}
            <span className="muted">{filteredExpenses.length} {filteredExpenses.length === 1 ? 'transaction' : 'transactions'}</span>
          </div>
        </div>
        <div className="overview-actions">
          <button className="history-btn" onClick={onShowGoals} aria-label="Goals" title="Goals">
            <svg className="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" />
              <circle cx="12" cy="12" r="4.5" />
              <circle cx="12" cy="12" r="1" />
            </svg>
            <span>Goals</span>
          </button>
          <button className="history-btn" onClick={onShowHistory} aria-label="History" title="History">
            <svg className="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>History</span>
          </button>
        </div>
      </div>

      <div className="dashboard-filters" aria-label="Filter dashboard expenses">
        <div className="field date-range-filter">
          <div className="date-range-buttons" role="group" aria-label="Date range">
            <button
              type="button"
              className={`date-range-button${period === 'month' ? ' selected' : ''}`}
              aria-pressed={period === 'month'}
              onClick={() => setPeriod('month')}
            >
              This month
            </button>
            <button
              type="button"
              className={`date-range-button${period === 'custom' ? ' selected' : ''}`}
              aria-pressed={period === 'custom'}
              onClick={() => {
                setCustomStart((start) => start || today)
                setCustomEnd((end) => end || today)
                setPeriod('custom')
              }}
            >
              Custom range
            </button>
          </div>
        </div>
        {period === 'custom' && (
          <div className="custom-date-range">
            <label className="field">
              <span>From</span>
              <input
                type="date"
                value={customStart}
                max={customEnd || today}
                onChange={(event) => {
                  const start = event.target.value
                  setCustomStart(start)
                  if (customEnd && start > customEnd) setCustomEnd(start)
                }}
              />
            </label>
            <label className="field">
              <span>To</span>
              <input
                type="date"
                value={customEnd}
                min={customStart}
                max={today}
                onChange={(event) => setCustomEnd(event.target.value)}
              />
            </label>
          </div>
        )}
      </div>

      <div className="overview-section-head">
        <h3>{showCategoryGoals ? 'Goal progress' : 'By category'}</h3>
        {hasCategoryGoals && (
          <div className="date-range-buttons compact" role="group" aria-label="Category view">
            <button type="button" className={`date-range-button${!showCategoryGoals ? ' selected' : ''}`} aria-pressed={!showCategoryGoals} onClick={() => setShowCategoryGoals(false)}>Spending</button>
            <button type="button" className={`date-range-button${showCategoryGoals ? ' selected' : ''}`} aria-pressed={showCategoryGoals} onClick={() => setShowCategoryGoals(true)}>Progress</button>
          </div>
        )}
      </div>
      <div key={showCategoryGoals ? 'category-goals' : 'category-expenses'} className="dashboard-view-content">
        {showCategoryGoals ? (
          categoryGoalRows.length === 0 ? (
            <p className="muted">No category goals for this selection.</p>
          ) : (
            <ul className="category-chart category-goal-chart">
              {categoryGoalRows.map((category) => (
                <li key={category.id}>
                  <strong className="category-goal-name">{category.name}</strong>
                  {category.goals.map((goal) => (
                    <Progress
                      key={goal.id}
                      spent={goalSpent(goal)}
                      target={Number(goal.amount)}
                      label={goalLabel(goal)}
                    />
                  ))}
                </li>
              ))}
            </ul>
          )
        ) : categoryPieRows.length === 0 ? (
          <EmptyState text="No expenses for this selection yet." onAction={onAddExpense} />
        ) : (
          <div
            className="category-pie-layout"
            onPointerDown={startCategoryHold}
            onPointerMove={moveCategoryHold}
            onPointerUp={cancelCategoryHold}
            onPointerCancel={cancelCategoryHold}
            onContextMenu={(event) => event.preventDefault()}
          >
            <CategoryDonut
              rows={categoryPieRows}
              total={categoryChartTotal}
              centerLabel={period === 'month' ? 'Spent this month' : 'Spent'}
              categories={lookups.categories}
              selectedId={categoryFilter}
              hoverId={hoverCategory}
              onSelect={toggleCategoryFilter}
              onHover={setHoverCategory}
            />
            <ul className="category-pie-legend" aria-label="Spending by category">
              {categoryPieRows.map((category) => {
                const percentage = categoryChartTotal
                  ? Math.round((category.total / categoryChartTotal) * 100)
                  : 0
                const trend = trendFor(category.id, category.total)
                return (
                  <li key={category.id}>
                    <button
                      type="button"
                      className={`category-pie-legend-button${categoryFilter === category.id ? ' selected' : ''}`}
                      data-category-id={category.id}
                      onClick={() => toggleCategoryFilter(category.id)}
                      onMouseEnter={() => setHoverCategory(category.id)}
                      onMouseLeave={() => setHoverCategory('')}
                      aria-pressed={categoryFilter === category.id}
                    >
                      <span className="category-pie-legend-name">
                        <i className="cat-dot" style={{ backgroundColor: colorFor(category.id) }} />
                        <span>{category.name}</span>
                        {trend && <small className={`trend ${trend.dir}`}>{trend.text}</small>}
                      </span>
                      <span className="category-pie-legend-value">
                        <strong>{fmt(category.total)}</strong>
                        <small>{percentage}%</small>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>

      {historyPromptCategory && (
        <div className="backdrop category-history-backdrop" onClick={() => setHistoryPromptCategoryId('')}>
          <section
            className="sheet category-history-prompt"
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-history-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="grab" aria-hidden="true" />
            <h2 id="category-history-title">View category history?</h2>
            <p>See {historyPromptCategory.name} transactions in History, filtered to this category.</p>
            <div className="category-history-actions">
              <button type="button" className="mini ghost" onClick={() => setHistoryPromptCategoryId('')}>Cancel</button>
              <button
                type="button"
                className="mini"
                onClick={() => {
                  const categoryId = historyPromptCategory.id
                  setHistoryPromptCategoryId('')
                  onShowHistory(categoryId)
                }}
              >
                See transactions
              </button>
            </div>
          </section>
        </div>
      )}

      {heroGoal && (
        <div className="overview-goal">
          <Progress spent={goalSpent(heroGoal)} target={Number(heroGoal.amount)} label={`Monthly goal · ${goalLabel(heroGoal)}`} pace={paceFraction} />
        </div>
      )}
    </section>
  )
}
