import { useEffect, useState } from 'react'
import { deleteAccount, updateMemberName } from './db.js'

export default function Settings({ user, memberName, onSignOut, onNameUpdated }) {
  const [name, setName] = useState(memberName)
  const [savingName, setSavingName] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => setName(memberName), [memberName])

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
      <div className="settings-heading">
        <span className="eyebrow">Account</span>
        <h2 id="settings-title">Settings</h2>
        <p className="muted">Manage your profile and account access.</p>
      </div>

      <form className="card settings-card" onSubmit={saveName}>
        <h3>Profile</h3>
        <label className="field" htmlFor="settings-name">
          <span>Name</span>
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
          <span>Email</span>
          <input id="settings-email" value={user.email || ''} readOnly />
        </label>
        <button className="settings-primary" type="submit" disabled={savingName || name.trim() === memberName}>
          {savingName ? 'Saving…' : 'Save name'}
        </button>
      </form>

      <section className="card settings-card">
        <h3>Sign out</h3>
        <p className="muted">Sign out of this account on this device.</p>
        <button className="settings-secondary" type="button" disabled={signingOut} onClick={signOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </section>

      <section className="card settings-card settings-danger">
        <h3>Delete account</h3>
        <p className="muted">Permanently delete your account, expenses, goals, tasks, and sharing connections. This also removes shared records involving your account. This cannot be undone.</p>
        <label className="field" htmlFor="delete-account-confirmation">
          <span>Type DELETE to confirm</span>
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

      {message && <p className="invite-message" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
