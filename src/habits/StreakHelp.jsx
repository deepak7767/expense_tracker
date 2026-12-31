import { EDITABLE_DAYS } from './habitUtils.js'

export default function StreakHelp() {
  return (
    <details className="hb-help">
      <summary>How streaks and points work</summary>
      <ul className="card">
        <li><strong>🔥 Streak = showing up.</strong> Every day you log counts, even a miss.</li>
        <li><strong>⭐ Points = achieving.</strong> Only days you meet the goal earn points.</li>
        <li><i className="done" />Green: achieved</li>
        <li><i className="part" />Red: missed</li>
        <li><i />Grey: not logged yet. Fill it in within {EDITABLE_DAYS} days to keep your streak.</li>
      </ul>
    </details>
  )
}
