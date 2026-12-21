import { useEffect, useState } from 'react'
import { deleteAccount, updateMemberName } from '../shared/db.js'
import { applyColorGradient, COLOR_GRADIENTS, getSavedGradientId, getSavedThemeMode, isDarkTheme, THEME_MODES } from '../shared/theme.js'

export default function Settings({ user, memberName, onSignOut, onNameUpdated }) {
  const [name, setName] = useState(memberName)
  const [savingName, setSavingName] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [colorGradient, setColorGradient] = useState(getSavedGradientId)
  const [themeMode, setThemeMode] = useState(getSavedThemeMode)
  const displayName = memberName || name || user.email?.split('@')[0] || 'Your account'
  const initials = displayName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()

  useEffect(() => setName(memberName), [memberName])

  function chooseColorGradient(id) {
    setColorGradient(id)
    localStorage.setItem('expense-tracker-color-gradient', id)
    applyColorGradient(id, themeMode)
  }

  function chooseThemeMode(mode) {
    setThemeMode(mode)
    localStorage.setItem('expense-tracker-theme-mode', mode)
    applyColorGradient(colorGradient, mode)
  }

  async function saveName(event) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName || trimmedName.length > 80) {
      setError('Enter a name between 1 and 80 characters.')
      return
    }

    setSavingName(true)
    setError('')
    setMessage('')
    try {
      await updateMemberName(user.id, trimmedName)
      onNameUpdated(trimmedName)
      setMessage('Name updated.')
    } catch (e) {
      setError(e.message || 'Could not update your name.')
    } finally {
      setSavingName(false)
    }
  }

  async function signOut() {
    setSigningOut(true)
    setError('')
    try {
      await onSignOut()
    } catch (e) {
      setError(e.message || 'Could not sign out.')
      setSigningOut(false)
    }
  }

  async function removeAccount() {
    setDeletingAccount(true)
    setError('')
    try {
      await deleteAccount()
    } catch (e) {
      setError(e.message || 'Could not delete your account.')
      setDeletingAccount(false)
      return
    }

    try {
      await onSignOut()
    } catch (e) {
      setError(`Your account was deleted, but this device could not sign out: ${e.message || 'please reload the page.'}`)
      setDeletingAccount(false)
    }
  }

  return (
    <section className="settings-page" aria-labelledby="settings-title">
      <header className="settings-hero">
        <div className="settings-hero-copy">
          <span className="eyebrow">Your account</span>
          <h2 id="settings-title">Settings</h2>
          <p>Personalize your profile and account access.</p>
        </div>
        <span className="settings-avatar" aria-hidden="true">{initials}</span>
      </header>

      {message && <p className="settings-feedback success" role="status">{message}</p>}
      {error && <p className="settings-feedback failure" role="alert">{error}</p>}

      <section className="card settings-card settings-theme-card">
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
            </svg>
          </span>
          <div>
            <h3>Appearance</h3>
            <p>Choose a light or dark look, or follow your device.</p>
          </div>
        </div>
        <div className="theme-mode-options" role="radiogroup" aria-label="App appearance">
          {THEME_MODES.map((mode) => (
            <button
              className={`theme-mode-option${themeMode === mode.id ? ' selected' : ''}`}
              type="button"
              role="radio"
              aria-checked={themeMode === mode.id}
              key={mode.id}
              onClick={() => chooseThemeMode(mode.id)}
            >
              <span>{mode.name}</span>
            </button>
          ))}
        </div>
      </section>

      <form className="card settings-card settings-profile-card" onSubmit={saveName}>
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20a7 7 0 0 1 14 0" />
            </svg>
          </span>
          <div>
            <h3>Profile details</h3>
            <p>Your name helps people recognize you.</p>
          </div>
        </div>
        <div className="settings-fields">
          <label className="field" htmlFor="settings-name">
            <span>Display name</span>
            <input
              id="settings-name"
              autoComplete="name"
              maxLength={80}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field" htmlFor="settings-email">
            <span>Email address</span>
            <input id="settings-email" value={user.email || ''} readOnly />
          </label>
        </div>
        <div className="settings-card-footer">
          <span className="settings-hint">Only your name can be changed here.</span>
          <button className="settings-primary" type="submit" disabled={savingName || name.trim() === memberName}>
            {savingName ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <section className="card settings-card settings-gradient-card">
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="8" />
              <path d="M12 4a8 8 0 0 1 0 16Z" />
            </svg>
          </span>
          <div>
            <h3>Color gradient</h3>
            <p>Choose the accent color used throughout the app.</p>
          </div>
        </div>
        <div className="gradient-options" role="radiogroup" aria-label="Color gradient">
          {COLOR_GRADIENTS.map((gradient) => {
            const dark = isDarkTheme(themeMode)
            const start = dark ? gradient.dark : gradient.light
            const end = dark ? gradient.darkEnd : gradient.lightEnd
            return (
              <button
                className={`gradient-option${colorGradient === gradient.id ? ' selected' : ''}`}
                type="button"
                role="radio"
                aria-checked={colorGradient === gradient.id}
                key={gradient.id}
                onClick={() => chooseColorGradient(gradient.id)}
              >
                <span
                  className="gradient-swatch"
                  style={{ background: `linear-gradient(135deg, ${start}, ${end})` }}
                  aria-hidden="true"
                />
                <span>{gradient.name}</span>
                {colorGradient === gradient.id && (
                  <svg className="gradient-check" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 10 3 3 7-7" />
                  </svg>
                )}
              </button>
            )
          })}
        </div>
      </section>

      <section className="card settings-card settings-signout-card">
        <div className="settings-section-heading">
          <span className="settings-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 17l5-5-5-5M15 12H3" />
              <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
            </svg>
          </span>
          <div>
            <h3>Sign out</h3>
            <p>End your session on this device.</p>
          </div>
        </div>
        <button className="settings-secondary" type="button" disabled={signingOut} onClick={signOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </section>

      <section className="card settings-card settings-danger">
        <div className="settings-section-heading">
          <span className="settings-section-icon danger-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3 2.8 19a1.4 1.4 0 0 0 1.2 2.1h16a1.4 1.4 0 0 0 1.2-2.1L12 3Z" />
              <path d="M12 9v4m0 3h.01" />
            </svg>
          </span>
          <div>
            <h3>Delete account</h3>
            <p>This action is permanent.</p>
          </div>
        </div>
        <p className="settings-danger-copy">Your profile, expenses, goals, tasks, and sharing connections will be deleted, including shared records involving your account. This cannot be undone.</p>
        <label className="field" htmlFor="delete-account-confirmation">
          <span>Type <strong>DELETE</strong> to confirm</span>
          <input
            id="delete-account-confirmation"
            autoComplete="off"
            value={deleteConfirmation}
            onChange={(event) => setDeleteConfirmation(event.target.value)}
          />
        </label>
        <button
          className="settings-delete"
          type="button"
          disabled={deletingAccount || deleteConfirmation !== 'DELETE'}
          onClick={removeAccount}
        >
          {deletingAccount ? 'Deleting account…' : 'Delete account permanently'}
        </button>
      </section>
    </section>
  )
}
