import { db } from '@/lib/db'
import { getReleaseRequest } from '@/lib/properties'
import { releaseAction } from '../../actions'
import { Button, Notice, Page } from '../../ui/kit'

export default async function ReleasePage({ params }: PageProps<'/release/[token]'>) {
  const { token } = await params
  const request = await getReleaseRequest(db(), token)

  if (request.state === 'not_found') {
    return (
      <Page title="Link not found">
        <p className="text-stone-600">This link is not valid. It may have been copied incompletely.</p>
      </Page>
    )
  }

  const answered = {
    released: 'You shared your home records with the new owner. Thank you.',
    declined: 'You chose not to share your home records. The new owner only sees records from their own time there.',
    expired: 'This request has expired. The new owner only sees records from their own time there.',
  } as const

  return (
    <Page title={request.address}>
      {request.state === 'pending' ? (
        <form action={releaseAction.bind(null, token)} className="space-y-4">
          <p className="text-stone-600">
            A new owner has added this home to Home Butler. Do you want to share the home records from your time there
            with them, such as repairs, appliances and warranties?
          </p>
          <div className="flex gap-3">
            <Button name="choice" value="release">Share my records</Button>
            <Button name="choice" value="decline" variant="quiet">Don&apos;t share</Button>
          </div>
        </form>
      ) : (
        <Notice tone={request.state === 'released' ? 'info' : 'warn'}>{answered[request.state]}</Notice>
      )}
    </Page>
  )
}
