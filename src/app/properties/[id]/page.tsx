import Link from 'next/link'
import { notFound } from 'next/navigation'
import { formatAddress } from '@/lib/address'
import { db } from '@/lib/db'
import { getPropertyForUser, visibleRecords, type AddOutcome } from '@/lib/properties'
import { requireUser } from '@/lib/session'
import { moveOutAction } from '../../actions'
import { Button, Notice, Page } from '../../ui/kit'
import { AddRecordForm } from './add-record-form'

const ADDED_MESSAGES: Record<AddOutcome, { tone: 'info' | 'warn'; text: string }> = {
  created: { tone: 'info', text: 'Property added. You are its owner.' },
  already_owner: { tone: 'info', text: 'You already own this property.' },
  associated: { tone: 'info', text: 'Property added to your homes.' },
  associated_released: {
    tone: 'info',
    text: 'Property added. The previous owner shared their home records with you.',
  },
  associated_pending: {
    tone: 'warn',
    text: 'Property added. You can see records from today on. We emailed and texted the previous owner asking them to share earlier records.',
  },
}

export default async function PropertyPage({ params, searchParams }: PageProps<'/properties/[id]'>) {
  const { id } = await params
  const { added } = await searchParams
  const user = await requireUser()
  const access = await getPropertyForUser(db(), user.id, id).catch(() => null)
  if (!access) notFound()
  const records = await visibleRecords(db(), user.id, id)
  const outcome = typeof added === 'string' && added in ADDED_MESSAGES ? (added as AddOutcome) : undefined
  // Once history has been released, the "waiting on the previous owner" banner is out of date.
  const message = outcome && !(outcome === 'associated_pending' && access.hasReleasedHistory) ? ADDED_MESSAGES[outcome] : undefined
  const { association } = access

  return (
    <Page title={formatAddress(access.property)}>
      <div className="space-y-3">
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <p className="text-sm text-stone-600">
          {access.isCurrentOwner
            ? `You've owned this home since ${association.startDate}.`
            : `You owned this home from ${association.startDate} to ${association.endDate}. You can still see records from your time here.`}
          {access.isCurrentOwner && !access.hasReleasedHistory && access.pendingReleaseFromPriorOwner &&
            ' Earlier records stay hidden until the previous owner shares them.'}
        </p>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold">Home records</h2>
      {records.length === 0 ? (
        <p className="text-stone-600">No records yet.</p>
      ) : (
        <ul className="space-y-2">
          {records.map((r) => (
            <li key={r.id} className="rounded-lg border border-stone-200 bg-white px-4 py-3">
              <div className="flex justify-between gap-4">
                <span className="font-medium">{r.title}</span>
                <span className="text-sm text-stone-500">{r.recordDate}</span>
              </div>
              {r.notes && <p className="mt-1 text-sm text-stone-600">{r.notes}</p>}
              <p className="mt-1 text-xs text-stone-400">Added by {r.createdBy}</p>
            </li>
          ))}
        </ul>
      )}

      {access.isCurrentOwner && (
        <>
          <h2 className="mt-8 mb-3 text-lg font-semibold">Add a record</h2>
          <AddRecordForm propertyId={id} />

          <details className="mt-10 rounded-lg border border-stone-200 px-4 py-3">
            <summary className="cursor-pointer font-medium">Moving out?</summary>
            <form action={moveOutAction.bind(null, id)} className="mt-3 space-y-3">
              <p className="text-sm text-stone-600">
                This ends your ownership today. You can share your records with whoever owns the home next.
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="release" value="yes" defaultChecked /> Share my records with the next owner
              </label>
              <Button variant="quiet">End my ownership</Button>
            </form>
          </details>
        </>
      )}

      <Link href="/properties" className="mt-8 inline-block text-sm text-stone-600 underline">
        Back to your homes
      </Link>
    </Page>
  )
}
