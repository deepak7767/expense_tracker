import { useEffect, useRef } from 'react'

export default function LongPressButton({ onLongPress, onClick, title, onKeyDown, children, ...props }) {
  const timer = useRef(null)
  const suppressClick = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  function clearTimer() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  function handlePointerDown(event) {
    if (event.button !== 0 || !onLongPress) return
    clearTimer()
    timer.current = setTimeout(() => {
      suppressClick.current = true
      onLongPress()
    }, 550)
  }

  function handleClick(event) {
    if (suppressClick.current) {
      suppressClick.current = false
      event.preventDefault()
      return
    }
    onClick()
  }

  return (
    <button
      {...props}
      type="button"
      title={title}
      onPointerDown={handlePointerDown}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onContextMenu={(event) => event.preventDefault()}
      onClick={handleClick}
      onKeyDown={(event) => {
        if (event.key === 'F2' && onLongPress) {
          event.preventDefault()
          onLongPress()
        } else {
          onKeyDown?.(event)
        }
      }}
    >
      {children}
    </button>
  )
}
