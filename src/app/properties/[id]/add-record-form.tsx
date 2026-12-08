'use client'

import { useActionState } from 'react'
import { addRecordAction } from '../../actions'
import { Button, Field, Notice } from '../../ui/kit'

export function AddRecordForm({ propertyId }: { propertyId: string }) {
  const [state, action, pending] = useActionState(addRecordAction.bind(null, propertyId), {})
  return (
    <form action={action} className="space-y-3">
      <Field label="What happened" name="title" placeholder="Furnace serviced" required />
      <Field label="Notes (optional)" name="notes" />
      <Field label="Date" name="recordDate" type="date" required />
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <Button disabled={pending}>Save record</Button>
    </form>
  )
}
