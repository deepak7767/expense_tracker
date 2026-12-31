// Phone-app behaviour shared by every screen: sheets slide away when closed and can be dragged
// down to dismiss. It works on the DOM so each sheet does not need its own code.
import './motion.css'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function tick(ms = 20) {
  navigator.vibrate?.(ms) // Android only; iOS has no vibration API
}

// React removes a closed sheet at once, so animate a non-interactive copy of it out.
function animateOut(backdrop) {
  if (reduced() || backdrop.dataset.ghost) return
  const scrolled = [...backdrop.querySelectorAll('*')].map((node) => node.scrollTop)
  const ghost = backdrop.cloneNode(true)
  ghost.dataset.ghost = '1'
  ghost.classList.add('leaving')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'))
  ghost.querySelectorAll('[autofocus]').forEach((node) => node.removeAttribute('autofocus'))
  document.body.appendChild(ghost)
  ghost.querySelectorAll('*').forEach((node, index) => { if (scrolled[index]) node.scrollTop = scrolled[index] })
  window.setTimeout(() => ghost.remove(), 240)
}

export function installMotion() {
  new MutationObserver((records) => {
    const removed = []
    let replaced = false
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.classList?.contains('backdrop') && !node.dataset.ghost) replaced = true
      }
      for (const node of record.removedNodes) {
        if (node.classList?.contains('backdrop')) removed.push(node)
      }
    }
    // One sheet swapping for another should not flash two dimmed layers.
    if (!replaced) removed.forEach(animateOut)
  }).observe(document.body, { childList: true, subtree: true })

  let drag = null
  const reset = (sheet) => {
    sheet.style.transition = 'transform .28s cubic-bezier(.2,.9,.25,1)'
    sheet.style.transform = ''
  }

  document.addEventListener('touchstart', (event) => {
    // An empty handler is also what lets :active styles show on iOS.
    const handle = event.target.closest?.('.grab, .sheet-head, .hx-top')
    if (!handle || event.touches.length !== 1 || event.target.closest('button, input, select, textarea, a, label')) return
    const backdrop = handle.closest('.backdrop')
    const sheet = backdrop?.firstElementChild
    if (!sheet || sheet.scrollTop > 0) return
    drag = { backdrop, sheet, y: event.touches[0].clientY, at: event.timeStamp, delta: 0 }
  }, { passive: true })

  document.addEventListener('touchmove', (event) => {
    if (!drag) return
    drag.delta = Math.max(0, event.touches[0].clientY - drag.y)
    if (event.cancelable) event.preventDefault()
    drag.sheet.style.transition = 'none'
    drag.sheet.style.transform = `translateY(${drag.delta}px)`
  }, { passive: false })

  const release = (event) => {
    if (!drag) return
    const { backdrop, sheet, delta, at } = drag
    drag = null
    const flicked = delta > 40 && delta / Math.max(1, event.timeStamp - at) > 0.5
    if (event.type === 'touchend' && (delta > 110 || flicked)) {
      backdrop.click() // the sheet's own close handler
      window.setTimeout(() => { if (sheet.isConnected) reset(sheet) }, 60)
    } else reset(sheet)
  }
  document.addEventListener('touchend', release)
  document.addEventListener('touchcancel', release)
}
