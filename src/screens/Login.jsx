import { useState } from 'react'
import { friendly, sb } from '../supabase.js'
import { Button, Field, Notice, Page } from '../ui.jsx'

// Step 1: email. Step 2: the code Supabase emails. New and returning people use the same screen;
// after the code, App shows signup to anyone without a name and phone yet.
export default function Login() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function sendCode(e) {
    e?.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await sb.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } })
    setBusy(false)
    if (error) {
      setError(/rate|seconds/i.test(error.message) ? 'We just sent a code. Wait a minute before asking for another.' : friendly(error))
      if (!sent) return
    }
    setSent(true)
    if (!error) setInfo(`We sent a sign-in code to ${email.trim().toLowerCase()}.`)
  }

  async function verify(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) setError(/expired|invalid/i.test(error.message) ? 'That code is not right or has expired. Try again, or ask for a new one.' : friendly(error))
  }

  if (!sent) {
    return (
      <Page title="Sign in to Home Butler">
        <form onSubmit={sendCode} className="stack">
          <p className="muted">Enter your email and we&apos;ll send you a sign-in code.</p>
          <Field label="Email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <Notice tone="error">{error}</Notice>}
          <Button disabled={busy}>{busy ? 'Sending…' : 'Send code'}</Button>
        </form>
      </Page>
    )
  }

  return (
    <Page title="Check your email">
      <form onSubmit={verify} className="stack">
        {info && <Notice>{info}</Notice>}
        <Field
          label="Sign-in code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6,10}"
          required
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="row">
          <Button disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</Button>
          <Button quiet type="button" disabled={busy} onClick={sendCode}>Send a new code</Button>
          <Button quiet type="button" onClick={() => { setSent(false); setCode(''); setError(''); setInfo('') }}>Use another email</Button>
        </div>
      </form>
    </Page>
  )
}
