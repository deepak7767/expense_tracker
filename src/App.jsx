import { useEffect, useState } from 'react'
import Home from './pages/Home.jsx'
import { supabase, LOGIN_PAGE } from './lib/db.js'

// Auth guard: no session -> back to your login page (index.html).
export default function App() {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return location.replace(LOGIN_PAGE)
      setUser(data.session.user); setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evt, session) => {
      if (evt === 'SIGNED_OUT' || !session) location.replace(LOGIN_PAGE)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  if (!ready) return null
  return <Home user={user} onSignOut={() => supabase.auth.signOut()} />
}
