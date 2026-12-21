import { useEffect, useState } from 'react'
import Home from './Home.jsx'
import { acceptMemberInvite, supabase, LOGIN_PAGE } from '../shared/db.js'
import { acceptHabitGroupInvite } from '../habits/habitsDb.js'
import { applyColorGradient } from '../shared/theme.js'

// Auth guard: no session -> back to your login page (index.html).
export default function App() {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [inviteNotice, setInviteNotice] = useState('')
  const [habitNotice, setHabitNotice] = useState('')
  const [authError, setAuthError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    applyColorGradient()
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
    const handleColorScheme = () => applyColorGradient()
    colorScheme.addEventListener('change', handleColorScheme)

    let active = true
    const inviteToken = new URLSearchParams(location.search).get('invite')
    const habitGroupInviteToken = new URLSearchParams(location.search).get('habit_group_invite')
    const getLoginUrl = () => {
      const url = new URL(LOGIN_PAGE, location.href)
      const pendingInvite = new URLSearchParams(location.search).get('invite')
      if (pendingInvite) url.searchParams.set('invite', pendingInvite)
      const pendingGroupInvite = new URLSearchParams(location.search).get('habit_group_invite')
      if (pendingGroupInvite) url.searchParams.set('habit_group_invite', pendingGroupInvite)
      return url.href
    }

    const { data: sub } = supabase.auth.onAuthStateChange((evt, session) => {
      if (active && (evt === 'SIGNED_OUT' || !session)) location.replace(getLoginUrl())
    })

    async function initializeAuth() {
      try {
        setAuthError('')
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        if (!active) return
        if (!data.session) return location.replace(getLoginUrl())

        let notice = ''
        if (inviteToken) {
          try {
            await acceptMemberInvite(inviteToken)
            notice = 'Invite accepted. You can now access the items they shared with you.'
          } catch (e) {
            notice = e.message || 'Could not accept invite'
          }
          if (!active) return
          const cleanUrl = new URL(location.href)
          cleanUrl.searchParams.delete('invite')
          history.replaceState(null, '', cleanUrl)
        }

        let groupNotice = ''
        if (habitGroupInviteToken) {
          try {
            await acceptHabitGroupInvite(habitGroupInviteToken)
            groupNotice = 'Group invite accepted. You can now track this group’s habits.'
          } catch (e) {
            groupNotice = e.message || 'Could not accept group invite'
          }
          if (!active) return
          const cleanUrl = new URL(location.href)
          cleanUrl.searchParams.delete('habit_group_invite')
          history.replaceState(null, '', cleanUrl)
        }

        if (!active) return
        setInviteNotice(notice)
        setHabitNotice(groupNotice)
        setUser(data.session.user)
        setReady(true)
      } catch (e) {
        if (active) setAuthError(e.message || 'Could not initialize authentication')
      }
    }
    initializeAuth()

    return () => {
      active = false
      sub.subscription.unsubscribe()
      colorScheme.removeEventListener('change', handleColorScheme)
    }
  }, [retryCount])

  if (authError) {
    return (
      <main className="auth-init" role="alert">
        <h1>Could not sign you in</h1>
        <p>{authError}</p>
        <button type="button" className="mini" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
      </main>
    )
  }
  if (!ready) {
    return <main className="auth-init" role="status"><p>Checking your session…</p></main>
  }
  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
  }

  return <Home user={user} inviteNotice={inviteNotice} habitNotice={habitNotice} onSignOut={signOut} />
}
