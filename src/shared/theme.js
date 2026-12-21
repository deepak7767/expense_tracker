export const COLOR_GRADIENTS = [
  { id: 'green', name: 'Green', light: '#0f766e', dark: '#2dd4bf', lightEnd: '#22c55e', darkEnd: '#86efac' },
  { id: 'blue', name: 'Blue', light: '#2563eb', dark: '#60a5fa', lightEnd: '#06b6d4', darkEnd: '#22d3ee' },
  { id: 'purple', name: 'Purple', light: '#7c3aed', dark: '#c4b5fd', lightEnd: '#ec4899', darkEnd: '#f0abfc' },
  { id: 'orange', name: 'Orange', light: '#ea580c', dark: '#fb923c', lightEnd: '#facc15', darkEnd: '#fde047' },
  { id: 'rose', name: 'Rose', light: '#e11d48', dark: '#fb7185', lightEnd: '#f97316', darkEnd: '#fdba74' },
  { id: 'red', name: 'Red', light: '#dc2626', dark: '#f87171', lightEnd: '#e11d48', darkEnd: '#fda4af' },
  { id: 'indigo', name: 'Indigo', light: '#4338ca', dark: '#818cf8', lightEnd: '#3b82f6', darkEnd: '#93c5fd' },
  { id: 'cyan', name: 'Cyan', light: '#0891b2', dark: '#22d3ee', lightEnd: '#14b8a6', darkEnd: '#5eead4' },
  { id: 'pink', name: 'Pink', light: '#db2777', dark: '#f472b6', lightEnd: '#a855f7', darkEnd: '#d8b4fe' },
  { id: 'amber', name: 'Amber', light: '#d97706', dark: '#fbbf24', lightEnd: '#ef4444', darkEnd: '#fb7185' },
  { id: 'mint', name: 'Mint', light: '#059669', dark: '#34d399', lightEnd: '#06b6d4', darkEnd: '#67e8f9' },
]

export const THEME_MODES = [
  { id: 'system', name: 'System' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
]

export function getSavedGradientId() {
  const saved = localStorage.getItem('expense-tracker-color-gradient')
  return COLOR_GRADIENTS.some((gradient) => gradient.id === saved) ? saved : 'green'
}

export function getSavedThemeMode() {
  const saved = localStorage.getItem('expense-tracker-theme-mode')
  return THEME_MODES.some((mode) => mode.id === saved) ? saved : 'system'
}

export function isDarkTheme(mode = getSavedThemeMode()) {
  return mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

export function applyColorGradient(id = getSavedGradientId(), mode = getSavedThemeMode()) {
  const gradient = COLOR_GRADIENTS.find((item) => item.id === id) || COLOR_GRADIENTS[0]
  const dark = isDarkTheme(mode)
  const brand = dark ? gradient.dark : gradient.light
  const end = dark ? gradient.darkEnd : gradient.lightEnd
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'

  root.style.setProperty('--brand', brand)
  root.style.setProperty('--brand-ink', dark ? '#04211d' : '#fff')
  root.style.setProperty('--brand-gradient', `linear-gradient(135deg, ${brand}, ${end})`)
  root.style.setProperty('--page-glow', `color-mix(in srgb, ${brand} 10%, transparent)`)
  root.style.setProperty('--select-focus', `color-mix(in srgb, ${brand} 14%, transparent)`)

  const themeColor = [...document.querySelectorAll('meta[name="theme-color"]')]
    .find((meta) => !meta.media || window.matchMedia(meta.media).matches)
  const background = getComputedStyle(root).getPropertyValue('--bg').trim()
  if (themeColor && background) themeColor.content = background
}
