import { redirect } from 'next/navigation'
import { currentSession } from '@/lib/session'
import { Page } from '../ui/kit'
import { LoginForm } from './login-form'

export default async function LoginPage() {
  const session = await currentSession()
  if (session?.userId) redirect('/properties')
  return (
    <Page title="Sign in to Home Butler">
      <LoginForm />
    </Page>
  )
}
