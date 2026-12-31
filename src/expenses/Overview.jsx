import { useEffect, useRef, useState } from 'react'
import { categoryColor, categoryIcon, CategoryDonut, EmptyState, fmt, Progress } from '../shared/dashboardUtils.jsx'
import DatePickerSheet from '../shared/DatePickerSheet.jsx'
import { tick } from '../shared/motion.js'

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
  filteredExpenseCount,
  hasPeriodComparison,
  periodChange,
  showMonthDelta,
  monthDelta,
  prevTotal,
  compareLabel,
  onShowGoals,
  onShowHistory,
  onCategoryLongPress,
  showCategoryGoals,
  setShowCategoryGoals,
  hasCategoryGoals,
  categoryGoalRows,
  categoryPieRows,
  categoryChartTotal,
  categoryFilters,
  setCategoryFilters,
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
  const [datePickerField, setDatePickerField] = useState('')
  const [showAllCategories, setShowAllCategories] = useState(false)
  const colorFor = (id) => categoryColor(id, lookups.categories)
  const categoryHoldTimer = useRef(null)
  const categoryFeedbackTimer = useRef(null)
  const categoryHoldOrigin = useRef(null)
  const pendingHistoryCategoryId = useRef('')
  const longPressTriggered = useRef(false)
  const [heldCategoryId, setHeldCategoryId] = useState('')
  const [dateFilterOpen, setDateFilterOpen] = useState(false)

  useEffect(() => () => {
    window.clearTimeout(categoryHoldTimer.current)
    window.clearTimeout(categoryFeedbackTimer.current)
  }, [])

  const startCategoryHold = (event) => {
    if (event.pointerType !== 'touch') return
    const categoryId = event.target.closest('[data-category-id]')?.dataset.categoryId
    if (!categoryId) return
    window.clearTimeout(categoryHoldTimer.current)
    window.clearTimeout(categoryFeedbackTimer.current)
    longPressTriggered.current = false
    pendingHistoryCategoryId.current = ''
    setHeldCategoryId('')
    categoryHoldOrigin.current = { x: event.clientX, y: event.clientY }
    categoryHoldTimer.current = window.setTimeout(() => {
      tick(35) // the hold has registered
      longPressTriggered.current = true
      pendingHistoryCategoryId.current = categoryId
      setHeldCategoryId(categoryId)
    }, 550)
  }
  const stopCategoryHold = () => {
    window.clearTimeout(categoryHoldTimer.current)
    categoryHoldOrigin.current = null
  }
  const cancelCategoryHold = () => {
    stopCategoryHold()
    window.clearTimeout(categoryFeedbackTimer.current)
    pendingHistoryCategoryId.current = ''
    setHeldCategoryId('')
  }
  const finishCategoryHold = () => {
    stopCategoryHold()
    const categoryId = pendingHistoryCategoryId.current
    pendingHistoryCategoryId.current = ''
    if (categoryId) {
      window.setTimeout(() => {
        onCategoryLongPress(categoryId)
        longPressTriggered.current = false
      }, 0)
      categoryFeedbackTimer.current = window.setTimeout(() => setHeldCategoryId(''), 350)
    }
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
    tick()
    const clearing = categoryFilters.includes(id)
    setCategoryFilters((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
    if (clearing) setHoverCategory('')
  }
  const resetCategoryFilter = () => {
    setCategoryFilters([])
    setHoverCategory('')
    setHeldCategoryId('')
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
            <span className="muted">{filteredExpenseCount} {filteredExpenseCount === 1 ? 'transaction' : 'transactions'}</span>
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
          <button
            type="button"
            className={`history-btn date-filter-toggle${dateFilterOpen ? ' selected' : ''}`}
            onClick={() => setDateFilterOpen((open) => !open)}
            aria-label="Filter dates"
            aria-expanded={dateFilterOpen}
            aria-controls="expense-date-filter"
            title="Filter dates"
          >
            <svg className="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5h16l-6.5 7.5v5L10.5 19v-6.5L4 5Z" />
            </svg>
            <span>Filter</span>
          </button>
        </div>
      </div>

      {dateFilterOpen && <div id="expense-date-filter" className="dashboard-filters" aria-label="Filter dashboard expenses">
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
            <button type="button" className="custom-date-button" onClick={() => setDatePickerField('start')}>
              <span>From</span>
              <strong>{customStart || 'Choose date'}</strong>
            </button>
            <button type="button" className="custom-date-button" onClick={() => setDatePickerField('end')}>
              <span>To</span>
              <strong>{customEnd || 'Choose date'}</strong>
            </button>
            <DatePickerSheet
              open={Boolean(datePickerField)}
              value={datePickerField === 'start' ? customStart : customEnd}
              min={datePickerField === 'end' ? customStart : undefined}
              max={datePickerField === 'start' ? (customEnd || today) : today}
              title={datePickerField === 'start' ? 'Choose start date' : 'Choose end date'}
              onChange={(value) => {
                if (datePickerField === 'start') {
                  setCustomStart(value)
                  if (customEnd && value > customEnd) setCustomEnd(value)
                } else {
                  setCustomEnd(value)
                }
              }}
              onClose={() => setDatePickerField('')}
            />
          </div>
        )}
      </div>}

      <div className="overview-section-head">
        <h3>{showCategoryGoals ? 'Goal progress' : 'By category'}</h3>
        <div className="category-head-actions">
          {categoryFilters.length > 0 && (
            <button type="button" className="category-reset" onClick={resetCategoryFilter} aria-label="Show all categories">↺ Reset</button>
          )}
          {hasCategoryGoals && (
            <div className="date-range-buttons compact" role="group" aria-label="Category view">
              <button type="button" className={`date-range-button${!showCategoryGoals ? ' selected' : ''}`} aria-pressed={!showCategoryGoals} onClick={() => setShowCategoryGoals(false)}>Spending</button>
              <button type="button" className={`date-range-button${showCategoryGoals ? ' selected' : ''}`} aria-pressed={showCategoryGoals} onClick={() => setShowCategoryGoals(true)}>Progress</button>
            </div>
          )}
        </div>
      </div>
      <div key={showCategoryGoals ? 'category-goals' : 'category-expenses'} className="dashboard-view-content">
        {showCategoryGoals ? (
          categoryGoalRows.length === 0 ? (
            <p className="muted">No category goals for this selection.</p>
          ) : (
            <ul className="category-chart category-goal-chart">
              {categoryGoalRows.map((category) => (
                <li key={category.id}>
                  <strong className="category-goal-name">{categoryIcon(category)} {category.name}</strong>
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
            onPointerUp={finishCategoryHold}
            onPointerCancel={() => {
              cancelCategoryHold()
              longPressTriggered.current = false
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <CategoryDonut
              rows={categoryPieRows}
              total={categoryChartTotal}
              centerLabel={period === 'month' ? 'Spent this month' : 'Spent'}
              categories={lookups.categories}
              selectedIds={categoryFilters}
              hoverId={hoverCategory}
              heldId={heldCategoryId}
              onSelect={toggleCategoryFilter}
              onHover={setHoverCategory}
            />
            <ul id="category-pie-legend" className="category-pie-legend" aria-label="Spending by category">
              {(showAllCategories ? categoryPieRows : categoryPieRows.slice(0, 3)).map((category) => {
                const percentage = categoryChartTotal
                  ? Math.round((category.total / categoryChartTotal) * 100)
                  : 0
                const trend = trendFor(category.id, category.total)
                return (
                  <li key={category.id}>
                    <button
                      type="button"
                      className={`category-pie-legend-button${categoryFilters.includes(category.id) ? ' selected' : ''}${heldCategoryId === category.id ? ' long-pressed' : ''}`}
                      data-category-id={category.id}
                      onClick={() => toggleCategoryFilter(category.id)}
                      onMouseEnter={() => setHoverCategory(category.id)}
                      onMouseLeave={() => setHoverCategory('')}
                      aria-pressed={categoryFilters.includes(category.id)}
                    >
                      <span className="category-pie-legend-name">
                        <i className="cat-dot" style={{ backgroundColor: colorFor(category.id) }} />
                        <span className="category-pie-legend-emoji" aria-hidden="true">{categoryIcon(category)}</span>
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
            {categoryPieRows.length > 3 && (
              <button
                type="button"
                className="category-pie-expand"
                aria-expanded={showAllCategories}
                aria-controls="category-pie-legend"
                onClick={() => setShowAllCategories((shown) => !shown)}
              >
                {showAllCategories ? 'Show fewer categories' : 'Show all categories'}
                <svg className={showAllCategories ? 'expanded' : ''} viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="m5 7.5 5 5 5-5" />
                </svg>
              </button>
            )}
          </div>
        )}
      </div>

      {heroGoal && (
        <div className="overview-goal">
          <Progress spent={goalSpent(heroGoal)} target={Number(heroGoal.amount)} label={`Monthly goal · ${goalLabel(heroGoal)}`} pace={paceFraction} />
        </div>
      )}
    </section>
  )
}
