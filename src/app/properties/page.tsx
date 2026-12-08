import Link from 'next/link'
import { redirect } from 'next/navigation'
import { formatAddress } from '@/lib/address'
import { db } from '@/lib/db'
import { listUserProperties } from '@/lib/properties'
import { requireUser } from '@/lib/session'
import { logoutAction } from '../actions'
import { Button, Page } from '../ui/kit'

export default async function PropertiesPage() {
  const user = await requireUser()
  const homes = await listUserProperties(db(), user.id)
  const current = homes.filter((h) => h.endDate === null)
  const past = homes.filter((h) => h.endDate !== null)

  // With no home yet, the only thing to do is add one.
  if (current.length === 0 && past.length === 0) redirect('/properties/new')

  return (
    <Page
      title={`Hi, ${user.name.split(' ')[0]}`}
      actions={
        <form action={logoutAction}>
          <Button variant="quiet">Sign out</Button>
        </form>
      }
    >
      <h2 className="mb-3 text-lg font-semibold">Your homes</h2>
      {current.length === 0 ? (
        <p className="mb-4 text-stone-600">You don&apos;t own a home in Home Butler right now.</p>
      ) : (
        <ul className="mb-4 space-y-2">
          {current.map((h) => (
            <li key={h.id}>
              <Link
                href={`/properties/${h.id}`}
                className="block rounded-lg border border-stone-200 bg-white px-4 py-3 hover:border-emerald-700"
              >
                <span className="font-medium">{formatAddress(h)}</span>
                <span className="block text-sm text-stone-500">Owner since {h.startDate}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/properties/new" className="inline-block rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900">
        Add a property
      </Link>

      {past.length > 0 && (
        <>
          <h2 className="mt-10 mb-3 text-lg font-semibold">Previous homes</h2>
          <ul className="space-y-2">
            {past.map((h) => (
              <li key={h.id}>
                <Link href={`/properties/${h.id}`} className="block rounded-lg border border-stone-200 px-4 py-3 text-stone-600 hover:border-stone-400">
                  {formatAddress(h)}
                  <span className="block text-sm">
                    {h.startDate} to {h.endDate}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  )
}
