import Link from 'next/link'
import { db } from '@/lib/db'
import { listUserProperties } from '@/lib/properties'
import { requireUser } from '@/lib/session'
import { Page } from '../../ui/kit'
import { AddPropertyForm } from './add-property-form'

export default async function NewPropertyPage() {
  const user = await requireUser()
  const hasHomes = (await listUserProperties(db(), user.id)).length > 0
  return (
    <Page title="Add your property">
      {!hasHomes && <p className="mb-4 text-stone-600">You don&apos;t have a property yet. Add your home to get started.</p>}
      <AddPropertyForm />
      {hasHomes && (
        <Link href="/properties" className="mt-6 inline-block text-sm text-stone-600 underline">
          Back to your homes
        </Link>
      )}
    </Page>
  )
}
