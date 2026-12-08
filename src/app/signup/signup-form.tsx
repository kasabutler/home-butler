'use client'

import { useActionState } from 'react'
import { signupAction } from '../actions'
import { Button, Field, Notice } from '../ui/kit'

export function SignupForm() {
  const [state, action, pending] = useActionState(signupAction, {})
  return (
    <form action={action} className="space-y-4">
      <Field label="Name" name="name" autoComplete="name" required autoFocus />
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" required />
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <Button disabled={pending}>Continue</Button>
    </form>
  )
}
