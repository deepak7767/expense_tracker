export const COLOR_GRADIENTS = [
  { id: 'green', name: 'Green', light: '#0f766e', dark: '#2dd4bf', lightEnd: '#22c55e', darkEnd: '#86efac' },
  { id: 'blue', name: 'Blue', light: '#2563eb', dark: '#60a5fa', lightEnd: '#06b6d4', darkEnd: '#22d3ee' },
  { id: 'purple', name: 'Purple', light: '#7c3aed', dark: '#c4b5fd', lightEnd: '#ec4899', darkEnd: '#f0abfc' },
  { id: 'orange', name: 'Orange', light: '#ea580c', dark: '#fb923c', lightEnd: '#facc15', darkEnd: '#fde047' },
  { id: 'rose', name: 'Rose', light: '#e11d48', dark: '#fb7185', lightEnd: '#f97316', darkEnd: '#fdba74' },
]

export function getSavedGradientId() {
  const saved = localStorage.getItem('expense-tracker-color-gradient')
  return COLOR_GRADIENTS.some((gradient) => gradient.id === saved) ? saved : 'green'
}

export function applyColorGradient(id = getSavedGradientId()) {
  const gradient = COLOR_GRADIENTS.find((item) => item.id === id) || COLOR_GRADIENTS[0]
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const brand = dark ? gradient.dark : gradient.light
  const end = dark ? gradient.darkEnd : gradient.lightEnd
  const root = document.documentElement

  root.style.setProperty('--brand', brand)
  root.style.setProperty('--brand-ink', dark ? '#04211d' : '#fff')
  root.style.setProperty('--brand-gradient', `linear-gradient(135deg, ${brand}, ${end})`)
  root.style.setProperty('--page-glow', `color-mix(in srgb, ${brand} 10%, transparent)`)
  root.style.setProperty('--select-focus', `color-mix(in srgb, ${brand} 14%, transparent)`)
}
