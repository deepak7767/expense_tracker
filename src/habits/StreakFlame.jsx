import { useEffect, useRef, useState } from 'react'

// Streak badge: the flame flickers while a streak is alive and flares when it grows.
export default function StreakFlame({ streak }) {
  const previous = useRef(streak)
  const [flare, setFlare] = useState(false)

  useEffect(() => {
    const grew = streak > previous.current
    previous.current = streak
    setFlare(grew)
    if (!grew) return undefined
    const timer = window.setTimeout(() => setFlare(false), 1100)
    return () => window.clearTimeout(timer)
  }, [streak])

  return (
    <span className={`hb-streak${streak > 0 ? ' lit' : ''}${flare ? ' flare' : ''}`} title="Current streak" aria-label={`Current streak ${streak}`}>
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
