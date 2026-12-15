import { useEffect, useState } from 'react'
import Home from './Home.jsx'
import { acceptMemberInvite, supabase, LOGIN_PAGE } from './db.js'
import { applyColorGradient } from './theme.js'

// Auth guard: no session -> back to your login page (index.html).
export default function App() {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [inviteNotice, setInviteNotice] = useState('')

  useEffect(() => {
    applyColorGradient()
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
    const handleColorScheme = () => applyColorGradient()
    colorScheme.addEventListener('change', handleColorScheme)

    let active = true
    const inviteToken = new URLSearchParams(location.search).get('invite')
    const getLoginUrl = () => {
      const url = new URL(LOGIN_PAGE, location.href)
      const pendingInvite = new URLSearchParams(location.search).get('invite')
      if (pendingInvite) url.searchParams.set('invite', pendingInvite)
      return url.href
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return location.replace(getLoginUrl())

      let notice = ''
      if (inviteToken) {
        try {
          await acceptMemberInvite(inviteToken)
          notice = 'Invite accepted. You can now access the items they shared with you.'
        } catch (e) {
          notice = e.message || 'Could not accept invite'
        }
        const cleanUrl = new URL(location.href)
        cleanUrl.searchParams.delete('invite')
        history.replaceState(null, '', cleanUrl)
      }

      if (!active) return
      setInviteNotice(notice)
      setUser(data.session.user)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evt, session) => {
      if (evt === 'SIGNED_OUT' || !session) location.replace(getLoginUrl())
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
      colorScheme.removeEventListener('change', handleColorScheme)
    }
  }, [])

  if (!ready) return null
  async function signOut() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) throw error
  }

  return <Home user={user} inviteNotice={inviteNotice} onSignOut={signOut} />
}
