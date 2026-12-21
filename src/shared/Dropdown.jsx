import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export default function Dropdown({ label, value, options, onChange, placeholder, required = false }) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [position, setPosition] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const optionRefs = useRef([])
  const listId = useId()
  const selectedOption = options.find((option) => option.value === value)

  function getPosition() {
    const bounds = triggerRef.current?.getBoundingClientRect()
    if (!bounds) return null

    const gap = 6
    const desiredHeight = Math.min(280, Math.max(44, options.length * 44) + 12)
    const below = window.innerHeight - bounds.bottom - 8
    const above = bounds.top - 8
    const openAbove = below < desiredHeight && above > below
    const available = Math.max(60, (openAbove ? above : below) - gap)
    const maxHeight = Math.min(280, available)
    const height = Math.min(desiredHeight, maxHeight)
    const width = Math.min(bounds.width, window.innerWidth - 16)
    const left = Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8))
    const top = openAbove
      ? Math.max(8, bounds.top - height - gap)
      : Math.max(8, Math.min(bounds.bottom + gap, window.innerHeight - height - 8))

    return { left, top, width, maxHeight }
  }

  function firstEnabledIndex(fromEnd = false) {
    const indexes = options.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0)
    return indexes.length ? indexes[fromEnd ? indexes.length - 1 : 0] : -1
  }

  function openMenu(fromEnd = false) {
    const selectedIndex = options.findIndex((option) => option.value === value && !option.disabled)
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex(fromEnd))
    setPosition(getPosition())
    setOpen(true)
  }

  function moveActive(direction) {
    setActiveIndex((current) => {
      if (!options.length) return -1
      let next = current
      for (let count = 0; count < options.length; count += 1) {
        next = (next + direction + options.length) % options.length
        if (!options[next].disabled) return next
      }
      return -1
    })
  }

  function choose(option) {
    if (option.disabled) return
    onChange(option.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openMenu(event.key === 'ArrowUp')
      else moveActive(event.key === 'ArrowDown' ? 1 : -1)
      return
    }

    if ((event.key === 'Home' || event.key === 'End') && open) {
      event.preventDefault()
      setActiveIndex(firstEnabledIndex(event.key === 'End'))
      return
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open) openMenu()
      else if (options[activeIndex]) choose(options[activeIndex])
      return
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'Tab' && open) {
      setOpen(false)
    }
  }

  useEffect(() => {
    if (!open) return undefined

    const updatePosition = () => setPosition(getPosition())
    const closeOnOutsidePointer = (event) => {
      if (triggerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return
      setOpen(false)
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, options.length])

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, open])

  return (
    <div className={`dropdown${open ? ' open' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className="dropdown-trigger"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
        aria-required={required}
        onClick={() => open ? setOpen(false) : openMenu()}
        onKeyDown={handleKeyDown}
      >
        <span className={`dropdown-value${selectedOption ? '' : ' placeholder'}`}>
          {selectedOption?.label ?? placeholder ?? 'Select an option'}
        </span>
        <span className="dropdown-chevron" aria-hidden="true" />
      </button>
      {open && position && createPortal(
        <ul
          ref={menuRef}
          id={listId}
          className="dropdown-menu"
          role="listbox"
          aria-label={`${label} options`}
          style={position}
        >
          {options.length ? options.map((option, index) => (
            <li
              key={option.value}
              ref={(element) => { optionRefs.current[index] = element }}
              id={`${listId}-option-${index}`}
              className={`dropdown-option${index === activeIndex ? ' active' : ''}${option.value === value ? ' selected' : ''}${option.disabled ? ' disabled' : ''}`}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              onPointerMove={() => !option.disabled && setActiveIndex(index)}
              onClick={() => choose(option)}
            >
              <span>{option.label}</span>
              {option.value === value && <span className="dropdown-check" aria-hidden="true">✓</span>}
            </li>
          )) : (
            <li className="dropdown-empty">No options available</li>
          )}
        </ul>,
        document.body
      )}
    </div>
  )
}
