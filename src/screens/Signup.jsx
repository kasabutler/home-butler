import { useState } from 'react'
import { friendly, sb } from '../supabase.js'
import { Button, Field, Notice, Page } from '../ui.jsx'

export default function Signup({ email, userId, onDone }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(e) {
    e.preventDefault()
    if (!/^\+?[\d\s().-]{7,20}$/.test(phone.trim())) return setError('Enter a valid phone number.')
    setBusy(true)
    const { error } = await sb.from('profiles').insert({ id: userId, email, name: name.trim(), phone: phone.trim() })
    setBusy(false)
    if (error) return setError(friendly(error))
    onDone()
  }

  return (
    <Page title="Welcome to Home Butler">
      <form onSubmit={save} className="stack">
        <p className="muted">You&apos;re new here. Tell us a little about you to finish setting up {email}.</p>
        <Field label="Name" autoComplete="name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Phone" type="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="row">
          <Button disabled={busy}>Continue</Button>
          <Button quiet type="button" onClick={() => sb.auth.signOut()}>Sign out</Button>
        </div>
      </form>
    </Page>
  )
}
