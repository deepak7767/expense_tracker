// Lets the day-end reminder re-check as soon as a task or habit changes.
export const DAY_ACTIVITY = 'day-activity'
export const announceActivity = () => window.dispatchEvent(new Event(DAY_ACTIVITY))
