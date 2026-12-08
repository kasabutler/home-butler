'use client'

import { useActionState } from 'react'
import { addPropertyAction } from '../../actions'
import { Button, Field, Notice } from '../../ui/kit'

export function AddPropertyForm() {
  const [state, action, pending] = useActionState(addPropertyAction, {})
  return (
    <form action={action} className="space-y-4">
      <Field label="Street" name="street" autoComplete="address-line1" required autoFocus />
      <Field label="Apt or unit (optional)" name="apt" autoComplete="address-line2" />
      <div className="grid grid-cols-6 gap-3">
        <div className="col-span-3">
          <Field label="City" name="city" autoComplete="address-level2" required />
        </div>
        <div className="col-span-1">
          <Field label="State" name="state" autoComplete="address-level1" maxLength={2} required />
        </div>
        <div className="col-span-2">
          <Field label="Zip" name="zip" autoComplete="postal-code" inputMode="numeric" required />
        </div>
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <Button disabled={pending}>{pending ? 'Adding…' : 'Add property'}</Button>
    </form>
  )
}
