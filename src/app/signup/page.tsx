import { redirect } from 'next/navigation'
import { currentSession } from '@/lib/session'
import { Page } from '../ui/kit'
import { SignupForm } from './signup-form'

export default async function SignupPage() {
  const session = await currentSession()
  if (!session) redirect('/login')
  if (session.userId) redirect('/properties')
  return (
    <Page title="Welcome to Home Butler">
      <p className="mb-4 text-stone-600">
        You&apos;re new here. Tell us a little about you to finish setting up {session.email}.
      </p>
      <SignupForm />
    </Page>
  )
}
