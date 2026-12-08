import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { configured, sb } from './supabase.js'
import { Loading, Notice, Page } from './ui.jsx'
import Login from './screens/Login.jsx'
import Signup from './screens/Signup.jsx'
import Homes from './screens/Homes.jsx'
import AddProperty from './screens/AddProperty.jsx'
import Property from './screens/Property.jsx'

export default function App() {
  // session: undefined while loading, null when signed out
  const [session, setSession] = useState(undefined)
  // profile: undefined while loading, null when this person hasn't given name and phone yet
  const [profile, setProfile] = useState(undefined)

  useEffect(() => {
    if (!configured) return
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id
  const loadProfile = useCallback(async () => {
    if (!userId) return setProfile(undefined)
    const { data } = await sb.from('profiles').select('id, email, name, phone').eq('id', userId).maybeSingle()
    setProfile(data ?? null)
  }, [userId])
  useEffect(() => {
    // Runs outside the auth callback so the Supabase call doesn't wait on it.
    setTimeout(loadProfile, 0)
  }, [loadProfile])

  if (!configured) {
    return (
      <Page title="Home Butler">
        <Notice tone="warn">
          Home Butler isn&apos;t connected to its database yet. Add the Supabase project address and key (see the README).
        </Notice>
      </Page>
    )
  }
  if (session === undefined || (session && profile === undefined)) {
    return (
      <Page title="Home Butler">
        <Loading />
      </Page>
    )
  }
  if (!session) return <Login />
  if (!profile) return <Signup email={session.user.email} userId={userId} onDone={loadProfile} />

  return (
    <Routes>
      <Route path="/" element={<Homes profile={profile} />} />
      <Route path="/add" element={<AddProperty />} />
      <Route path="/property/:id" element={<Property />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
