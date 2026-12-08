'use client'

import { useActionState } from 'react'
import { sendPinAction, verifyPinAction, type LoginState } from '../actions'
import { Button, Field, Notice } from '../ui/kit'

export function LoginForm() {
  const [emailState, sendPin, sending] = useActionState(sendPinAction, { step: 'email' } as LoginState)
  const [pinState, checkPin, checking] = useActionState(verifyPinAction, { step: 'pin' } as LoginState)

  if (emailState.step === 'email') {
    return (
      <form action={sendPin} className="space-y-4">
        <p className="text-stone-600">Enter your email and we&apos;ll send you a sign-in code.</p>
        <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
        {emailState.error && <Notice tone="error">{emailState.error}</Notice>}
        <Button disabled={sending}>{sending ? 'Sending…' : 'Send code'}</Button>
      </form>
    )
  }

  return (
    <div className="space-y-4">
      {emailState.info && !pinState.error && <Notice>{emailState.info}</Notice>}
      <form action={checkPin} className="space-y-4">
        <input type="hidden" name="email" value={emailState.email} />
        <Field
          label="6-digit code"
          name="pin"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          pattern="\d{6}"
          required
          autoFocus
        />
        {pinState.error && <Notice tone="error">{pinState.error}</Notice>}
        <div className="flex gap-3">
          <Button disabled={checking}>{checking ? 'Checking…' : 'Sign in'}</Button>
        </div>
      </form>
      <form action={sendPin}>
        <input type="hidden" name="email" value={emailState.email} />
        <Button variant="quiet" disabled={sending}>Send a new code</Button>
      </form>
    </div>
  )
}
