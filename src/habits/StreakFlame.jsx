import { useEffect, useRef, useState } from 'react'

// Streak badge: the flame flickers while a streak is alive and flares when it grows.
export default function StreakFlame({ streak, waiting = false }) {
  const previous = useRef(streak)
  const wasWaiting = useRef(waiting)
  const [flare, setFlare] = useState(false)

  useEffect(() => {
    // Flare when the streak grows, or relights after a gap is filled in.
    const grew = streak > previous.current || (wasWaiting.current && !waiting && streak > 0)
    wasWaiting.current = waiting
    previous.current = streak
    setFlare(grew)
    if (!grew) return undefined
    const timer = window.setTimeout(() => setFlare(false), 1100)
    return () => window.clearTimeout(timer)
  }, [streak, waiting])

  return (
    <span className={`hb-streak${streak > 0 ? (waiting ? ' waiting' : ' lit') : ''}${flare ? ' flare' : ''}`} title={waiting ? 'Logging streak, waiting for missed entries' : 'Logging streak'} aria-label={`Logging streak ${streak}${waiting ? ', waiting for missed entries' : ''}`}>
      <span className="hb-fire" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path className="hb-fire-outer" d="M12 2c1 4 7 6.500 7 13a7 7 0 0 1-14 0c0-3 1.500-5 3-6.500 0 2 1 3 2 3.500C9.500 8 10.500 4.500 12 2z" />
          <path className="hb-fire-inner" d="M12.300 11c.5 2.500 3.700 3.500 3.700 6.500a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1.200.6 1.900 1.300 2.100-.2-1.800.2-3.300 1-4.600z" />
        </svg>
        <i /><i /><i />
      </span>
      <b key={streak}>{streak}</b>
    </span>
  )
}
